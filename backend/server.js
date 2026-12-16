import express from 'express';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const { DB_HOST, DB_USER, DB_PASSWORD, DB_NAME, JWT_SECRET, PORT = 4000 } = process.env;
if (!JWT_SECRET) throw new Error('JWT_SECRET is not set');
const pool = mysql.createPool({ host: DB_HOST, user: DB_USER, password: DB_PASSWORD, allowPublicKeyRetrieval: ['localhost', '127.0.0.1'].includes(DB_HOST), database: DB_NAME, dateStrings: true });
const q = async (sql, args, conn = pool) => (await conn.execute(sql, args))[0];
const fail = (status, message) => Object.assign(new Error(message), { status });
const app = express();
app.use(express.json());

const userSql = `SELECT u.id, u.name, u.role, u.school_id, u.password_hash, s.name school
  FROM users u JOIN schools s ON s.id = u.school_id`;

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const [u] = await q(`${userSql} WHERE u.email = ?`, [String(email ?? '')]);
  if (!u || !(await bcrypt.compare(String(password ?? ''), u.password_hash))) throw fail(401, 'Wrong email or password');
  const { password_hash, ...user } = u;
  res.json({ user, token: jwt.sign({ sub: u.id }, JWT_SECRET, { expiresIn: '8h' }) });
});

// Role and school are read from the database on each request, never from the client.
app.use('/api', async (req, res, next) => {
  let id;
  try { id = jwt.verify(req.headers.authorization?.split(' ')[1], JWT_SECRET, { algorithms: ['HS256'] }).sub; }
  catch { throw fail(401, 'Please log in again'); }
  [req.user] = await q(`${userSql} WHERE u.id = ?`, [id]);
  if (!req.user) throw fail(401, 'Please log in again');
  next();
});
const only = role => (req, res, next) => next(req.user.role === role ? undefined : fail(403, 'Your role cannot do this'));

app.get('/api/attendance', only('teacher'), async (req, res) => {
  res.json(await q(`SELECT a.id, a.date, a.status, st.name student, c.name class,
      EXISTS(SELECT 1 FROM correction_requests r WHERE r.attendance_id = a.id AND r.status = 'Pending') pending
    FROM attendance a JOIN students st ON st.id = a.student_id JOIN classes c ON c.id = st.class_id
    WHERE c.teacher_id = ? AND a.school_id = ? ORDER BY a.date DESC, c.name, st.name`,
    [req.user.id, req.user.school_id]));
});

app.get('/api/requests', async (req, res) => {
  const { id, school_id, role } = req.user;
  const mine = role === 'teacher';
  res.json(await q(`SELECT r.id, r.original_status, r.proposed_status, r.reason, r.status, r.requested_at, r.decided_at,
      a.date, a.status current_status, st.name student, c.name class, t.name requested_by, p.name decided_by
    FROM correction_requests r
    JOIN attendance a ON a.id = r.attendance_id JOIN students st ON st.id = a.student_id
    JOIN classes c ON c.id = st.class_id JOIN users t ON t.id = r.requested_by
    LEFT JOIN users p ON p.id = r.decided_by
    WHERE r.school_id = ? ${mine ? 'AND r.requested_by = ?' : ''} ORDER BY r.id DESC`,
    mine ? [school_id, id] : [school_id]));
});

async function transaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}
const audit = (conn, requestId, actorId, action) =>
  q('INSERT INTO audit_log (request_id, actor_id, action, at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [requestId, actorId, action], conn);

app.post('/api/requests', only('teacher'), async (req, res) => {
  const { attendanceId, proposedStatus } = req.body ?? {};
  const reason = String(req.body?.reason ?? '').trim();
  if (!Number.isInteger(attendanceId) || !['Present', 'Absent'].includes(proposedStatus))
    throw fail(400, 'Choose a record and a status');
  if (!reason || reason.length > 500) throw fail(400, 'Enter a reason of up to 500 characters');
  const id = await transaction(async conn => {
    const [a] = await q(`SELECT a.status FROM attendance a JOIN students st ON st.id = a.student_id
      JOIN classes c ON c.id = st.class_id
      WHERE a.id = ? AND a.school_id = ? AND c.teacher_id = ? FOR UPDATE`,
      [attendanceId, req.user.school_id, req.user.id], conn);
    if (!a) throw fail(404, 'Attendance record not found');
    if (a.status === proposedStatus) throw fail(400, `The record already says ${proposedStatus}`);
    const r = await q(`INSERT INTO correction_requests
      (school_id, attendance_id, requested_by, requested_at, original_status, proposed_status, reason)
      VALUES (?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?)`,
      [req.user.school_id, attendanceId, req.user.id, a.status, proposedStatus, reason], conn);
    await audit(conn, r.insertId, req.user.id, 'Requested');
    return r.insertId;
  });
  res.status(201).json({ id });
});

app.post('/api/requests/:id/decision', only('principal'), async (req, res) => {
  const decision = req.body?.decision;
  if (!['Approved', 'Rejected'].includes(decision)) throw fail(400, 'Decision must be Approved or Rejected');
  await transaction(async conn => {
    // The row lock makes a second simultaneous decision wait, then see the new status.
    const [r] = await q('SELECT * FROM correction_requests WHERE id = ? AND school_id = ? FOR UPDATE',
      [req.params.id, req.user.school_id], conn);
    if (!r) throw fail(404, 'Request not found');
    if (r.status !== 'Pending') throw fail(409, `This request was already ${r.status.toLowerCase()}`);
    if (decision === 'Approved') {
      const u = await q('UPDATE attendance SET status = ? WHERE id = ? AND status = ?',
        [r.proposed_status, r.attendance_id, r.original_status], conn);
      if (u.affectedRows !== 1) throw fail(409, 'Attendance changed since this request was made');
    }
    await q('UPDATE correction_requests SET status = ?, decided_by = ?, decided_at = UTC_TIMESTAMP() WHERE id = ?',
      [decision, req.user.id, r.id], conn);
    await audit(conn, r.id, req.user.id, decision);
  });
  res.json({ status: decision });
});

app.use((err, req, res, next) => {
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'A request for this record is already pending' });
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong on the server' });
});
app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));
