import fs from 'node:fs';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
const { DB_HOST, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
const db = await mysql.createConnection({ host: DB_HOST, user: DB_USER, password: DB_PASSWORD, allowPublicKeyRetrieval: ['localhost', '127.0.0.1'].includes(DB_HOST), multipleStatements: true });
await db.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\`; USE \`${DB_NAME}\`;`);
await db.query(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const add = (t, rows) => db.query(`INSERT INTO ${t} VALUES ?`, [rows]);
const hash = await bcrypt.hash('Password123', 10);
await add('schools', [[1, 'Sunrise Public School'], [2, 'Green Valley School']]);
await add('users', [
  [1, 1, 'Meera Iyer', 'principal@sunrise.school', hash, 'principal'],
  [2, 1, 'Anil Kumar', 'anil@sunrise.school', hash, 'teacher'],
  [3, 1, 'Farah Khan', 'farah@sunrise.school', hash, 'teacher'],
  [4, 2, 'Joseph Mathew', 'principal@greenvalley.school', hash, 'principal'],
  [5, 2, 'Priya Nair', 'priya@greenvalley.school', hash, 'teacher']]);
await add('classes', [[1, 1, 2, '8-A'], [2, 1, 3, '9-B'], [3, 2, 5, '8-A']]);
const students = [[1,1,1,'Rahul Sharma'],[2,1,1,'Sneha Reddy'],[3,1,1,'Venkata Sai Lakshmi Narasimha Rao'],
  [4,1,2,'Imran Ali'],[5,1,2,'Divya Menon'],[6,2,3,'Arjun Das'],[7,2,3,'Kavya Pillai']];
await add('students', students);
await add('attendance (school_id, student_id, date, status)', ['2026-12-15', '2026-12-16'].flatMap(d =>
  students.map(([id, school]) => [school, id, d, [1, 4, 6].includes(id) ? 'Absent' : 'Present'])));
console.log('Seeded. All passwords: Password123');
await db.end();
