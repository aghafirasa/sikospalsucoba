import { Router } from 'express';
import { choice, conflict, id, missing, text } from '../../errors.js';
import { one, sql, transaction } from '../../db/index.js';
import { photo, receivePhoto, sendPhoto } from '../../photos.js';
import { notify } from '../notifications/routes.js';

const statuses = ['received', 'processing', 'ready', 'done'];
const categories = { 'Air & pipa': 'air', 'Listrik & pencahayaan': 'listrik', Perabot: 'furnitur', Kebersihan: 'kebersihan' };
const statusSql = "CASE c.status WHEN 'diterima' THEN 'received' WHEN 'diproses' THEN 'processing' ELSE IF(c.dikonfirmasi=1,'done','ready') END";
const fields = `SELECT c.id,c.booking_id,c.user_id,c.created_at,c.deskripsi AS description,
  COALESCE(c.kategori_detail,CASE c.kategori WHEN 'air' THEN 'Air & pipa' WHEN 'listrik' THEN 'Listrik & pencahayaan'
    WHEN 'furnitur' THEN 'Perabot' WHEN 'kebersihan' THEN 'Kebersihan' ELSE 'Lainnya' END) AS category,
  ` + statusSql + ` AS status,p.nama AS property_name,r.nomor AS room_type
  FROM komplain c JOIN booking b ON b.id=c.booking_id JOIN kamar r ON r.id=b.kamar_id JOIN kos p ON p.id=r.kos_id `;

async function owned(db, complaintId, userId, lock = false) {
  const row = await one(db, fields + 'WHERE c.id=? AND c.user_id=? AND b.user_id=?' + (lock ? ' FOR UPDATE' : ''), [complaintId, userId, userId]);
  if (!row) throw missing('Komplain tidak ditemukan.');
  return row;
}

async function event(db, complaint, status, note, alert) {
  const storageStatus = { received: 'diterima', processing: 'diproses', ready: 'selesai', done: 'dikonfirmasi' };
  const result = await sql(db, 'INSERT INTO komplain_log (komplain_id,status,catatan) VALUES (?,?,?)', [complaint.id, storageStatus[status], note]);
  if (alert) await notify(db, complaint.user_id, 'complaints', complaint.id, alert, note, 'complaint:' + result.insertId);
}

async function storePhoto(db, complaintId, attachment) {
  const values = [attachment.name, attachment.mime, attachment.bytes];
  const first = await one(db, 'SELECT id FROM komplain_foto WHERE komplain_id=? ORDER BY urutan,id LIMIT 1', [complaintId]);
  if (first) {
    await sql(db, 'UPDATE komplain_foto SET path=?,mime=?,photo=? WHERE id=?', [...values, first.id]);
  } else {
    await sql(db, 'INSERT INTO komplain_foto (komplain_id,path,mime,photo) VALUES (?,?,?,?)', [complaintId, ...values]);
  }
}

export function complaintRoutes(db, cfg, currentDate) {
  const router = Router();
  router.get('/', async (req, res) => {
    const status = req.query.status === undefined ? null : choice(req.query.status, statuses, 'Status komplain');
    const values = [req.user.id, req.user.id];
    if (status) values.push(status);
    res.json(await sql(db, fields + 'WHERE c.user_id=? AND b.user_id=?' + (status ? ' AND (' + statusSql + ')=?' : '') +
      ' ORDER BY c.id DESC LIMIT 150', values));
  });
  router.post('/', receivePhoto, async (req, res) => {
    const attachment = photo(req.file, true);
    const bookingId = id(req.body?.booking_id);
    const category = text(req.body?.category, 'Kategori', 80);
    const description = text(req.body?.description, 'Deskripsi', 1500, 5);
    const current = currentDate();
    const complaintId = await transaction(db, async conn => {
      const lease = await one(conn, `SELECT id FROM booking WHERE id=? AND user_id=? AND status='disetujui'
        AND tgl_mulai<=? AND tgl_selesai>?`, [bookingId, req.user.id, current, current]);
      if (!lease) throw conflict('Komplain memerlukan sewa aktif.');
      const result = await sql(conn, `INSERT INTO komplain (user_id,booking_id,kategori,kategori_detail,deskripsi,process_after)
        VALUES (?,?,?,?,?,TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3)))`,
        [req.user.id, bookingId, categories[category] ?? 'lainnya', category, description, cfg.delay]);
      await storePhoto(conn, result.insertId, attachment);
      await event(conn, { id: result.insertId, user_id: req.user.id }, 'received', 'Komplain diterima.', 'Komplain diterima');
      return result.insertId;
    });
    res.status(201).json(await owned(db, complaintId, req.user.id));
  });
  router.get('/:id', async (req, res) => {
    const complaint = await owned(db, id(req.params.id), req.user.id);
    const timeline = await sql(db, `SELECT CASE status WHEN 'diterima' THEN 'received' WHEN 'diproses' THEN 'processing'
      WHEN 'selesai' THEN 'ready' ELSE 'done' END AS status,catatan AS note,created_at
      FROM komplain_log WHERE komplain_id=? ORDER BY id DESC`, [complaint.id]);
    res.json({ ...complaint, timeline });
  });
  router.get('/:id/photo', async (req, res) => {
    const complaint = await owned(db, id(req.params.id), req.user.id);
    sendPhoto(res, await one(db, 'SELECT mime,photo FROM komplain_foto WHERE komplain_id=? AND photo IS NOT NULL ORDER BY urutan,id LIMIT 1', [complaint.id]));
  });
  router.patch('/:id', receivePhoto, async (req, res) => {
    const attachment = photo(req.file);
    const category = text(req.body?.category, 'Kategori', 80);
    const description = text(req.body?.description, 'Deskripsi', 1500, 5);
    await transaction(db, async conn => {
      const complaint = await owned(conn, id(req.params.id), req.user.id, true);
      if (complaint.status !== 'received') throw conflict('Komplain yang sudah diproses terkunci.');
      await sql(conn, 'UPDATE komplain SET kategori=?,kategori_detail=?,deskripsi=? WHERE id=?',
        [categories[category] ?? 'lainnya', category, description, complaint.id]);
      if (attachment) await storePhoto(conn, complaint.id, attachment);
      await event(conn, complaint, 'received', 'Isi laporan diperbarui.');
    });
    res.sendStatus(204);
  });
  router.delete('/:id', async (req, res) => {
    await transaction(db, async conn => {
      const complaint = await owned(conn, id(req.params.id), req.user.id, true);
      if (complaint.status !== 'received') throw conflict('Komplain yang sudah diproses terkunci.');
      await sql(conn, 'DELETE FROM komplain WHERE id=?', [complaint.id]);
    });
    res.sendStatus(204);
  });
  router.post('/:id/:action', async (req, res) => {
    const action = choice(req.params.action, ['confirm', 'reopen'], 'Tindakan');
    await transaction(db, async conn => {
      const complaint = await owned(conn, id(req.params.id), req.user.id, true);
      if (action === 'confirm') {
        if (complaint.status !== 'ready') throw conflict('Perbaikan belum siap dikonfirmasi.');
        await sql(conn, 'UPDATE komplain SET dikonfirmasi=1,tgl_konfirmasi=UTC_TIMESTAMP(3),process_after=NULL WHERE id=?', [complaint.id]);
        await event(conn, complaint, 'done', 'Penyewa mengonfirmasi perbaikan.', 'Komplain selesai');
      } else {
        if (!['ready', 'done'].includes(complaint.status)) throw conflict('Tindakan belum tersedia untuk status komplain saat ini.');
        await sql(conn, "UPDATE komplain SET status='diproses',dikonfirmasi=0,tgl_konfirmasi=NULL,process_after=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3)) WHERE id=?", [cfg.delay, complaint.id]);
        await event(conn, complaint, 'processing', 'Penyewa meminta penanganan kembali.', 'Komplain dibuka kembali');
      }
    });
    res.sendStatus(204);
  });
  return router;
}

export async function refreshComplaints(db, cfg) {
  const waiting = "status IN ('diterima','diproses') AND process_after<=UTC_TIMESTAMP(3)";
  const rows = await sql(db, 'SELECT id FROM komplain WHERE ' + waiting + ' ORDER BY process_after,id LIMIT 50');
  for (const row of rows) {
    await transaction(db, async conn => {
      const complaint = await one(conn, 'SELECT id,user_id,status FROM komplain WHERE id=? AND ' + waiting + ' FOR UPDATE', [row.id]);
      if (!complaint) return;
      if (complaint.status === 'diterima') {
        await sql(conn, "UPDATE komplain SET status='diproses',process_after=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3)) WHERE id=?", [cfg.delay, row.id]);
        await event(conn, complaint, 'processing', 'Penanganan laporan dimulai.', 'Komplain sedang diproses');
      } else {
        await sql(conn, "UPDATE komplain SET status='selesai',dikonfirmasi=0,process_after=NULL WHERE id=?", [row.id]);
        await event(conn, complaint, 'ready', 'Periksa hasil perbaikan dan konfirmasi.', 'Komplain sudah ditangani');
      }
    });
  }
}
