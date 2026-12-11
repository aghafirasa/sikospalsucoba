import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { createPool, one, sql } from '../src/db/index.js';
import { addDays, addMonths, today } from '../src/modules/booking/calendar.js';
import { decideBooking } from '../src/modules/booking/routes.js';
import { ensureBills, refreshBilling } from '../src/modules/billing/routes.js';
import { refreshComplaints } from '../src/modules/complaints/routes.js';

const cfg = { ...config(), demo: true };
const pool = createPool();
const connection = await pool.getConnection().catch(async error => {
  await pool.end();
  throw error;
});
const runId = randomUUID();
const propertyName = 'SiKos smoke ' + runId;
const email = 'sikos-smoke-' + runId + '@example.test';
const otherEmail = 'sikos-other-' + runId + '@example.test';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/TF0AAAAASUVORK5CYII=', 'base64');
const execute = connection.execute.bind(connection);
let savepoint = 0;
let server;

// All API mutations run in one outer transaction. Route-level commits release
// savepoints, so the test can roll back the complete scenario.
const db = {
  execute,
  getConnection: async () => {
    const checkpoint = 'sikos_smoke_' + (++savepoint);
    return {
      execute,
      query: statement => {
        assert.equal(statement, 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      },
      beginTransaction: () => connection.query('SAVEPOINT ' + checkpoint),
      commit: () => connection.query('RELEASE SAVEPOINT ' + checkpoint),
      rollback: async () => {
        await connection.query('ROLLBACK TO SAVEPOINT ' + checkpoint);
        await connection.query('RELEASE SAVEPOINT ' + checkpoint);
      },
      release() {},
    };
  },
};

function form(fields = {}, withPhoto = true) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
  if (withPhoto) body.set('photo', new Blob([png], { type: 'image/png' }), 'uji.png');
  return body;
}

try {
  const tls = await one(connection, "SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  assert.ok(tls.Value, 'Koneksi Aiven harus memakai TLS.');
  await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
  await connection.beginTransaction();
  server = createApp(db, cfg).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;

  async function call(path, { method = 'GET', token, body, status = 200 } = {}) {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await fetch(base + path, { method, headers, body });
    if (!response.headers.get('content-type')?.includes('application/json') && response.status === 200) {
      assert.equal(status, 200);
      return Buffer.from(await response.arrayBuffer());
    }
    const result = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, method + ' ' + path + ' (' + (result?.error?.code ?? '') + ')');
    return result;
  }

  assert.equal((await call('/health')).database, 'terhubung');
  const registered = await call('/api/auth/register', { method: 'POST', status: 201, body: { name: 'Penyewa Uji', email, password: runId } });
  const signedIn = await call('/api/auth/login', { method: 'POST', body: { email, password: runId } });
  assert.equal(signedIn.user.id, registered.user.id);
  const other = await call('/api/auth/register', { method: 'POST', status: 201, body: { name: 'Penyewa Uji Kedua', email: otherEmail, password: runId } });
  const owner = { token: signedIn.token };
  const outsider = { token: other.token };
  const current = today(cfg.timeZone);

  const kos = await sql(db, 'INSERT INTO kos (nama,alamat,lat,lng,nama_pemilik,kontak_pemilik) VALUES (?,?,?,?,?,?)',
    [propertyName, 'Alamat uji', -7.77, 110.41, 'Pemilik Uji', '080000000000']);
  const room = await sql(db, 'INSERT INTO kamar (kos_id,nomor,harga) VALUES (?,?,?)', [kos.insertId, 'U01', 1000000]);
  const propertyPath = '/api/catalog/properties/' + kos.insertId;
  const found = await call('/api/catalog/properties?q=' + encodeURIComponent(runId) + '&record=1', owner);
  assert.equal(found[0].id, kos.insertId);
  assert.equal((await call('/kos/' + kos.insertId)).kamar[0].id, room.insertId);
  const [history] = await call('/api/catalog/history', owner);
  await call('/api/catalog/history/' + history.id, { ...owner, method: 'PATCH', status: 204, body: { keyword: 'uji' } });
  await call('/api/catalog/favorites/' + kos.insertId, { ...owner, method: 'PUT', status: 204, body: { alerts: false } });
  assert.equal((await call('/api/catalog/favorites', owner))[0].favorite_alerts, 0);
  console.log('M1: katalog lama dan baru, favorit, riwayat lulus.');

  const startsOn = addDays(current, 10);
  const formBooking = { type_id: room.insertId, starts_on: startsOn, months: 1 };
  const booking = await call('/api/bookings', { ...owner, method: 'POST', status: 201, body: formBooking });
  const collision = await call('/api/bookings', { ...outsider, method: 'POST', status: 201, body: formBooking });
  await sql(db, 'UPDATE booking_modul2 SET decision_due_at=UTC_TIMESTAMP(3) WHERE booking_id IN (?,?)', [booking.id, collision.id]);
  await decideBooking(db, booking, current, ensureBills);
  await decideBooking(db, collision, current, ensureBills);
  assert.equal((await call('/api/bookings/' + booking.id, owner)).status, 'approved');
  assert.equal((await call('/api/bookings/' + collision.id, outsider)).status, 'rejected');
  await call('/api/bookings/' + booking.id, { ...outsider, status: 404 });
  console.log('M2: persetujuan, bentrok, dan kepemilikan lulus.');

  const invoices = await call('/api/bills', owner);
  const bill = invoices.find(row => row.booking_id === booking.id);
  assert.ok(bill);
  const billPath = '/api/bills/' + bill.id;
  for (const status of ['rejected', 'accepted']) {
    await call(billPath + '/proof', { ...owner, method: 'PUT', body: form(), status: 204 });
    assert.deepEqual(await call(billPath + '/proof', owner), png);
    await sql(db, 'UPDATE bukti_pembayaran SET process_after=UTC_TIMESTAMP(3) WHERE tagihan_id=?', [bill.id]);
    await refreshBilling(db, cfg, current);
    assert.equal((await call(billPath, owner)).proof_status, status);
  }
  await call(billPath + '/proof', { ...owner, method: 'DELETE', status: 409 });
  console.log('M3: tagihan, unggah bukti, penolakan, unggah ulang, dan lunas lulus.');

  async function lease(start) {
    return (await sql(db, "INSERT INTO booking (user_id,kamar_id,tgl_mulai,tgl_selesai,durasi_bulan,status) VALUES (?,?,?,?,1,'disetujui')",
      [signedIn.user.id, room.insertId, start, addMonths(start, 1)])).insertId;
  }
  const active = await lease(addDays(current, -5));
  const complaint = await call('/api/complaints', { ...owner, method: 'POST', status: 201,
    body: form({ booking_id: active, category: 'Air & pipa', description: 'Keran kamar bocor.' }) });
  const complaintPath = '/api/complaints/' + complaint.id;
  assert.deepEqual(await call(complaintPath + '/photo', owner), png);
  for (const status of ['processing', 'ready']) {
    await sql(db, 'UPDATE komplain SET process_after=UTC_TIMESTAMP(3) WHERE id=?', [complaint.id]);
    await refreshComplaints(db, cfg);
    assert.equal((await call(complaintPath, owner)).status, status);
  }
  await call(complaintPath + '/confirm', { ...owner, method: 'POST', status: 204 });
  await call(complaintPath + '/reopen', { ...owner, method: 'POST', status: 204 });
  assert.equal((await call(complaintPath, owner)).status, 'processing');
  console.log('M4: foto, progres, konfirmasi, dan buka kembali komplain lulus.');

  const ended = await lease(addMonths(addDays(current, -7), -2));
  await call('/api/reviews', { ...owner, method: 'POST', status: 409,
    body: form({ booking_id: active, stars: 4, comment: 'Sewa aktif.' }, false) });
  const review = await call('/api/reviews', { ...owner, method: 'POST', status: 201,
    body: form({ booking_id: ended, stars: 4, comment: 'Pengalaman baik.' }) });
  assert.equal((await call(propertyPath, owner)).rating, 4);
  await call('/api/reviews/' + review.id, { ...owner, method: 'PATCH', status: 204,
    body: form({ stars: 5, comment: 'Pengalaman sangat baik.' }, false) });
  assert.equal((await call('/kos/' + kos.insertId)).rata_rata_rating, 5);
  assert.deepEqual(await call('/api/reviews/' + review.id + '/photo', owner), png);
  await call('/api/reviews/' + review.id, { ...owner, method: 'DELETE', status: 204 });
  assert.equal((await call(propertyPath, owner)).rating, null);
  assert.ok((await call('/api/notifications', owner)).some(row => row.module === 'booking'));
  console.log('M5: ulasan pascasewa, foto, edit, hapus, dan agregasi rating lulus.');
} finally {
  try {
    if (server) await new Promise(resolve => server.close(resolve));
    await connection.rollback();
    assert.equal(await one(connection, 'SELECT id FROM users WHERE email=?', [email]), null);
    assert.equal(await one(connection, 'SELECT id FROM kos WHERE nama=?', [propertyName]), null);
    console.log('Transaksi uji dibatalkan. Data uji tidak tersimpan di Aiven.');
  } finally {
    connection.release();
    await pool.end();
  }
}
