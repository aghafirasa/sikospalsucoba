import { Router } from 'express';
import { choice, conflict, id, missing } from '../../errors.js';
import { one, sql, transaction } from '../../db/index.js';
import { leaseDates, today } from './calendar.js';
import { notify } from '../notifications/routes.js';

const databaseStatus = { pending: 'menunggu', approved: 'disetujui', rejected: 'ditolak', cancelled: 'dibatalkan' };
const labels = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak', cancelled: 'Dibatalkan' };
const fields = `SELECT b.id,b.user_id,b.kamar_id AS type_id,b.tgl_mulai AS starts_on,b.tgl_selesai AS ends_on,
  b.durasi_bulan AS months,COALESCE(m.monthly_price,r.harga) AS monthly_price,b.created_at,b.alasan_penolakan,
  CASE b.status WHEN 'menunggu' THEN 'pending' WHEN 'ditolak' THEN 'rejected'
    WHEN 'dibatalkan' THEN 'cancelled' ELSE 'approved' END AS status,
  m.history,r.nomor AS room_type,r.kos_id AS property_id,p.nama AS property_name,p.lat,p.lng,p.alamat AS address,
  IF(b.status IN ('disetujui','selesai'),r.nomor,NULL) AS room_label,
  IF(b.status IN ('disetujui','selesai'),r.id,NULL) AS room_id
  FROM booking b JOIN kamar r ON r.id=b.kamar_id JOIN kos p ON p.id=r.kos_id
  LEFT JOIN booking_modul2 m ON m.booking_id=b.id `;

function response(booking, includeHistory = false) {
  const { history, ...data } = booking;
  if (!includeHistory) return data;
  const entries = typeof history === 'string' ? JSON.parse(history) : history;
  const kinds = {
    created: 'pending', submitted: 'pending', requested: 'pending', rescheduled: 'pending', edited: 'pending',
    date_changed: 'pending', datesChanged: 'pending', menunggu: 'pending', disetujui: 'approved', selesai: 'approved',
    ditolak: 'rejected', dibatalkan: 'cancelled', canceled: 'cancelled',
  };
  const timeline = Array.isArray(entries) ? entries.map(entry => ({
    status: kinds[entry.kind] ?? (labels[entry.kind] ? entry.kind : booking.status),
    note: entry.note ?? '',
    created_at: typeof entry.at === 'string' ? entry.at.replace('T', ' ').replace(/Z$/, '') : booking.created_at,
  })).reverse() : [];
  if (!timeline.length) timeline.push({
    status: booking.status, note: booking.alasan_penolakan ?? '', created_at: booking.created_at,
  });
  return { ...data, timeline };
}

async function event(db, booking, status, note, shouldNotify = true) {
  const timestamp = new Date().toISOString();
  const entry = JSON.stringify({ at: timestamp, kind: status, note });
  await sql(db, "UPDATE booking_modul2 SET history=JSON_ARRAY_APPEND(history,'$',CAST(? AS JSON)),version=version+1 WHERE booking_id=?",
    [entry, booking.id]);
  if (shouldNotify) await notify(db, booking.user_id, 'booking', booking.id, 'Booking ' + labels[status].toLowerCase(), note);
}

async function owned(db, bookingId, userId, lock = false) {
  const row = await one(db, lock
    ? 'SELECT id,user_id,kamar_id,durasi_bulan,status FROM booking WHERE id=? AND user_id=? FOR UPDATE'
    : fields + 'WHERE b.id=? AND b.user_id=?', [bookingId, userId]);
  if (!row) throw missing('Booking tidak ditemukan.');
  return row;
}

export function bookingRoutes(db, cfg) {
  const router = Router();
  router.get('/', async (req, res) => {
    const where = ['b.user_id=?'];
    const values = [req.user.id];
    if (req.query.status !== undefined) {
      const status = choice(req.query.status, Object.keys(labels), 'Status booking');
      if (status === 'approved') {
        where.push("b.status IN ('disetujui','selesai')");
      } else {
        where.push('b.status=?');
        values.push(databaseStatus[status]);
      }
    }
    if (req.query.lease !== undefined) {
      const lease = choice(req.query.lease, ['active', 'ended'], 'Masa sewa');
      const current = today(cfg.timeZone);
      if (lease === 'active') {
        where.push("b.status='disetujui' AND b.tgl_mulai<=? AND b.tgl_selesai>?");
        values.push(current, current);
      } else {
        where.push("b.status IN ('disetujui','selesai') AND b.tgl_selesai<=? AND NOT EXISTS (SELECT 1 FROM ulasan v WHERE v.booking_id=b.id)");
        values.push(current);
      }
    }
    const rows = await sql(db, fields + 'WHERE ' + where.join(' AND ') + ' ORDER BY b.id DESC LIMIT 150', values);
    res.json(rows.map(row => response(row)));
  });
  router.post('/', async (req, res) => {
    const roomId = id(req.body?.room_id ?? req.body?.type_id);
    const { startsOn, endsOn, months } = leaseDates(req.body?.starts_on, req.body?.months, today(cfg.timeZone));
    const bookingId = await transaction(db, async conn => {
      const room = await one(conn, 'SELECT r.harga FROM kamar r JOIN kos p ON p.id=r.kos_id WHERE r.id=? AND r.tersedia=1 AND p.aktif=1', [roomId]);
      if (!room) throw missing('Kamar tidak tersedia.');
      const result = await sql(conn, `INSERT INTO booking (user_id,kamar_id,tgl_mulai,tgl_selesai,durasi_bulan,status)
        VALUES (?,?,?,?,?,'menunggu')`, [req.user.id, roomId, startsOn, endsOn, months]);
      await sql(conn, 'INSERT INTO booking_modul2 (booking_id,user_id,monthly_price,decision_due_at,history) VALUES (?,?,?,TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3)),JSON_ARRAY())',
        [result.insertId, req.user.id, room.harga, cfg.delay]);
      await event(conn, { id: result.insertId, user_id: req.user.id }, 'pending', 'Pengajuan diterima. Ketersediaan kamar akan diperiksa.');
      return result.insertId;
    });
    res.status(201).json(response(await owned(db, bookingId, req.user.id)));
  });
  router.get('/:id', async (req, res) => res.json(response(await owned(db, id(req.params.id), req.user.id), true)));
  router.patch('/:id', async (req, res) => {
    const bookingId = id(req.params.id);
    await transaction(db, async conn => {
      const booking = await owned(conn, bookingId, req.user.id, true);
      if (booking.status !== 'menunggu') throw conflict('Tanggal hanya dapat diubah saat booking menunggu.');
      const dates = leaseDates(req.body?.starts_on, booking.durasi_bulan, today(cfg.timeZone));
      await sql(conn, 'UPDATE booking SET tgl_mulai=?,tgl_selesai=? WHERE id=?', [dates.startsOn, dates.endsOn, bookingId]);
      await sql(conn, 'UPDATE booking_modul2 SET decision_due_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3)) WHERE booking_id=?', [cfg.delay, bookingId]);
      await event(conn, booking, 'pending', 'Tanggal masuk diperbarui.', false);
    });
    res.json(response(await owned(db, bookingId, req.user.id)));
  });
  router.delete('/:id', async (req, res) => {
    const bookingId = id(req.params.id);
    await transaction(db, async conn => {
      const booking = await owned(conn, bookingId, req.user.id, true);
      if (booking.status === 'dibatalkan') return;
      if (booking.status !== 'menunggu') throw conflict('Hanya booking yang menunggu yang dapat dibatalkan.');
      await sql(conn, "UPDATE booking SET status='dibatalkan' WHERE id=?", [bookingId]);
      await sql(conn, 'UPDATE booking_modul2 SET decision_due_at=NULL WHERE booking_id=?', [bookingId]);
      await event(conn, booking, 'cancelled', 'Booking dibatalkan oleh penyewa.');
    });
    res.sendStatus(204);
  });
  return router;
}

export function dueBookings(db) {
  return sql(db, `SELECT b.id,b.kamar_id AS type_id FROM booking_modul2 m JOIN booking b ON b.id=m.booking_id
    WHERE b.status='menunggu' AND m.decision_due_at<=UTC_TIMESTAMP(3) ORDER BY m.decision_due_at,b.id LIMIT 50`);
}

export async function decideBooking(db, candidate, currentDate, onApproval) {
  return transaction(db, async conn => {
    const room = await one(conn, 'SELECT id,tersedia FROM kamar WHERE id=? FOR UPDATE', [candidate.type_id]);
    const booking = await one(conn, `SELECT b.id,b.user_id,b.kamar_id,b.tgl_mulai AS starts_on,b.tgl_selesai AS ends_on,
      b.durasi_bulan AS months,m.monthly_price
      FROM booking b JOIN booking_modul2 m ON m.booking_id=b.id
      WHERE b.id=? AND b.status='menunggu' AND m.decision_due_at<=UTC_TIMESTAMP(3) FOR UPDATE`, [candidate.id]);
    if (!booking || booking.kamar_id !== candidate.type_id) return;
    const overlap = await one(conn, `SELECT id FROM booking WHERE kamar_id=? AND status IN ('disetujui','selesai')
      AND tgl_mulai<? AND tgl_selesai>? LIMIT 1`, [booking.kamar_id, booking.ends_on, booking.starts_on]);
    const approved = Boolean(room?.tersedia && !overlap && booking.starts_on >= currentDate);
    const status = approved ? 'approved' : 'rejected';
    const note = approved ? 'Kamar tersedia. Pengajuan Anda disetujui.' : 'Jadwal bentrok, kamar tidak tersedia, atau tanggal mulai telah lewat.';
    await sql(conn, 'UPDATE booking SET status=?,alasan_penolakan=? WHERE id=?', [databaseStatus[status], approved ? null : note, booking.id]);
    await sql(conn, 'UPDATE booking_modul2 SET decision_due_at=NULL WHERE booking_id=?', [booking.id]);
    await event(conn, booking, status, note);
    if (approved) await onApproval(conn, booking, currentDate);
  });
}
