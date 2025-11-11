import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import cors from 'cors';

dotenv.config();
const app = express();
app.use(express.json());
app.use(cors());

const {
  DB_HOST = 'localhost',
  DB_PORT = 3306,
  DB_USER = 'root',
  DB_PASSWORD = '',
  DB_NAME = 'notes_app',
  JWT_SECRET = 'changeme'
} = process.env;

// MySQL pool
const pool = mysql.createPool({
  host: DB_HOST,
  port: DB_PORT,
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
  waitForConnections: true,
  connectionLimit: 10
});

// Initialize tables
async function init() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB;`);
    await conn.query(`CREATE TABLE IF NOT EXISTS notes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      title VARCHAR(255) NOT NULL,
      body TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX(user_id)
    ) ENGINE=InnoDB;`);
    console.log('Tables ensured.');
  } finally {
    conn.release();
  }
}
init().catch(console.error);

// Helpers
function signToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// Routes
app.get('/api/health', (req, res) => res.json({ ok: true }));

app.post('/api/register', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });
  const hash = await bcrypt.hash(password, 10);
  try {
    const [result] = await pool.query('INSERT INTO users (email, password_hash) VALUES (?, ?)', [email, hash]);
    const user = { id: result.insertId, email };
    res.json({ token: signToken(user), user });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already registered' });
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });
  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  res.json({ token: signToken(user), user: { id: user.id, email: user.email } });
});

// Notes CRUD (per-user)
app.get('/api/notes', auth, async (req, res) => {
  const [rows] = await pool.query('SELECT * FROM notes WHERE user_id = ? ORDER BY updated_at DESC', [req.user.id]);
  res.json(rows);
});

app.post('/api/notes', auth, async (req, res) => {
  const { title, body } = req.body;
  if (!title || !body) return res.status(400).json({ error: 'title and body required' });
  const [result] = await pool.query('INSERT INTO notes (user_id, title, body) VALUES (?, ?, ?)', [req.user.id, title, body]);
  const [rows] = await pool.query('SELECT * FROM notes WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
});

app.put('/api/notes/:id', auth, async (req, res) => {
  const { title, body } = req.body;
  const id = req.params.id;
  const [owned] = await pool.query('SELECT id FROM notes WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (owned.length === 0) return res.status(404).json({ error: 'Note not found' });
  await pool.query('UPDATE notes SET title = ?, body = ? WHERE id = ?', [title, body, id]);
  const [rows] = await pool.query('SELECT * FROM notes WHERE id = ?', [id]);
  res.json(rows[0]);
});

app.delete('/api/notes/:id', auth, async (req, res) => {
  const id = req.params.id;
  const [owned] = await pool.query('SELECT id FROM notes WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (owned.length === 0) return res.status(404).json({ error: 'Note not found' });
  await pool.query('DELETE FROM notes WHERE id = ?', [id]);
  res.status(204).send();
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`API running on :${port}`));