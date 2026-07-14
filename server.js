/**
 * Minimal Express server scaffolding for NORTHWARD admissions sample app.
 * This file includes:
 * - Static routes for frontend
 * - API endpoint for applicant submission (/api/admissions)
 * - Screening endpoint to run auto-screening
 *
 * NOTE: This is a sample scaffold. Add full validation and security checks before production use.
 */
require('dotenv').config();

// Set default JWT secret if not provided
process.env.JWT_SECRET = process.env.JWT_SECRET || 'northward_default_jwt_secret_2026';
const express = require('express');
const multer = require('multer');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const cors = require('cors');
const fs = require('fs');
const jwt = require('jsonwebtoken');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.urlencoded({ extended: true }));

const db = new sqlite3.Database(process.env.DATABASE_URL || path.join(__dirname, 'db', 'northward.db'));

// Initialize database tables
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS applicants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    jamb_reg TEXT UNIQUE NOT NULL,
    jamb_score INTEGER,
    ssce_type TEXT,
    ssce_reg TEXT,
    ssce_year INTEGER,
    course_of_interest TEXT,
    dob TEXT,
    email TEXT,
    state_of_origin TEXT,
    lga TEXT,
    address TEXT,
    phone TEXT,
    passport_path TEXT,
    matric_number TEXT UNIQUE,
    reference_code TEXT UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS applicant_subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    applicant_id INTEGER,
    subject_name TEXT NOT NULL,
    grade TEXT NOT NULL,
    FOREIGN KEY (applicant_id) REFERENCES applicants(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS admissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    applicant_id INTEGER,
    admitted INTEGER DEFAULT 0,
    admission_date DATETIME,
    course TEXT,
    matric_number TEXT,
    jamb_reg TEXT,
    ssce_reg TEXT,
    accepted INTEGER DEFAULT NULL, -- NULL = pending, 1 = accepted, 0 = rejected
    accepted_date DATETIME,
    FOREIGN KEY (applicant_id) REFERENCES applicants(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER,
    applicant_id INTEGER,
    amount REAL,
    remit_ref TEXT,
    gateway TEXT,
    paid INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    verified_at DATETIME
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    description TEXT
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    department_id INTEGER,
    code TEXT UNIQUE NOT NULL,
    title TEXT,
    credit_unit INTEGER NOT NULL,
    level INTEGER DEFAULT 100,
    semester INTEGER DEFAULT 1,
    FOREIGN KEY (department_id) REFERENCES departments(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS student_course_registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER,
    course_id INTEGER,
    session TEXT,
    semester INTEGER,
    ca_score INTEGER DEFAULT 0,
    exam_score INTEGER DEFAULT 0,
    total_score INTEGER DEFAULT 0,
    grade TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES users(id),
    FOREIGN KEY (course_id) REFERENCES courses(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS lecturers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    course_id INTEGER,
    department_id INTEGER,
    email TEXT,
    phone TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (course_id) REFERENCES courses(id),
    FOREIGN KEY (department_id) REFERENCES departments(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS admission_criteria (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    min_jamb_score INTEGER DEFAULT 130,
    max_admissions INTEGER DEFAULT 20,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS hostel_bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    matric_number TEXT NOT NULL,
    jamb_phone TEXT NOT NULL,
    session TEXT NOT NULL,
    block TEXT NOT NULL,
    room TEXT NOT NULL,
    booking_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'pending'
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS rental_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id INTEGER,
    item_name TEXT NOT NULL,
    price REAL NOT NULL,
    FOREIGN KEY (booking_id) REFERENCES hostel_bookings(id)
  )`);

  // Insert default criteria if not exists
  db.run(`INSERT OR IGNORE INTO admission_criteria (id, min_jamb_score, max_admissions) VALUES (1, 130, 20)`);

  // Insert sample departments and courses
  db.run(`INSERT OR IGNORE INTO departments (id, name, description) VALUES 
    (1, 'Computer Science', 'Programming and software development'),
    (2, 'Business Administration', 'Management and business studies'),
    (3, 'Health Science', 'Nursing and health sciences')`);

  db.run(`INSERT OR IGNORE INTO courses (id, department_id, code, title, credit_unit, level, semester) VALUES 
    (1, 1, 'CSC101', 'Introduction to Computer Science', 3, 100, 1),
    (2, 1, 'CSC102', 'Programming Fundamentals', 3, 100, 2),
    (3, 2, 'BUS101', 'Principles of Management', 3, 100, 1),
    (4, 2, 'BUS102', 'Business Mathematics', 3, 100, 2),
    (5, 3, 'HSC101', 'Anatomy and Physiology', 3, 100, 1),
    (6, 3, 'HSC102', 'Basic Nursing', 3, 100, 2)`);

  // Initialize default admin user
  const adminPassword = 'admin123';
  const hashedPassword = bcrypt.hashSync(adminPassword, 10);
  db.run(`INSERT OR IGNORE INTO users (id, username, password_hash, role, email) VALUES 
    (1, 'admin', ?, 'admin', 'admin@northward.edu')`, [hashedPassword]);
});

// Static files (frontend)
app.use('/', express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/images', express.static(path.join(__dirname, 'images')));

// Multer setup for passport upload
const upload = multer({
  dest: path.join(__dirname, 'uploads'),
  limits: { fileSize: 2 * 1024 * 1024 } // 2MB
});

// Simple mail sender (nodemailer). Replace with real config.
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// Helper: grade => points mapping
const gradePoints = (grade) => {
  // Accept grade like 'A1','B2','C4' or numeric; map to points (higher better)
  const g = grade.toUpperCase();
  if (g.startsWith('A1')) return 6;
  if (g.startsWith('B2')) return 5;
  if (g.startsWith('B3')) return 4;
  if (g.startsWith('C4')) return 3;
  if (g.startsWith('C5')) return 2;
  if (g.startsWith('C6')) return 1;
  return 0;
};

// POST /api/admissions
// multipart/form-data with passport photo and subject arrays
app.post('/api/admissions', upload.single('passport'), async (req, res) => {
  try {
    const {
      full_name,
      jamb_reg,
      jamb_score,
      ssce_type,
      ssce_reg,
      ssce_year,
      course_of_interest,
      dob,
      email,
      state_of_origin,
      lga,
      address,
      phone,
      subjects_names,
      subjects_grades
    } = req.body;

    // Basic validation (expand in production)
    if (!full_name || !jamb_reg || !course_of_interest || !email) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Save applicant
    const passport_path = req.file ? `/uploads/${path.basename(req.file.path)}` : null;

    const applicantId = await new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO applicants
        (full_name, jamb_reg, jamb_score, ssce_type, ssce_reg, ssce_year, course_of_interest, dob, email, state_of_origin, lga, address, phone, passport_path)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          full_name, jamb_reg, parseInt(jamb_score || 0), ssce_type, ssce_reg, parseInt(ssce_year || 0),
          course_of_interest, dob || null, email, state_of_origin, lga, address, phone, passport_path
        ],
        function(err) {
          if (err) reject(err);
          else resolve(this.lastID);
        }
      );
    });

    // subjects_names and subjects_grades expected as JSON arrays (strings)
    const names = JSON.parse(subjects_names || '[]');
    const grades = JSON.parse(subjects_grades || '[]');
    for (let i = 0; i < Math.min(names.length, grades.length); i++) {
      await new Promise((resolve, reject) => {
        db.run(
          `INSERT INTO applicant_subjects (applicant_id, subject_name, grade) VALUES (?, ?, ?)`,
          [applicantId, names[i], grades[i]],
          function(err) {
            if (err) reject(err);
            else resolve();
          }
        );
      });
    }

    // generate matric and reference code
    const matric_number = `NWSMS/${new Date().getFullYear().toString().slice(-2)}/${String(applicantId).padStart(5,'0')}`;
    const reference_code = `REF${Date.now().toString().slice(-6)}${Math.floor(Math.random()*900+100)}`;

    await new Promise((resolve, reject) => {
      db.run(`UPDATE applicants SET matric_number=?, reference_code=? WHERE id=?`, [matric_number, reference_code, applicantId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });

    // Send simple email with reference code (async, errors ignored)
    transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: email,
      subject: 'Northward Application Received',
      text: `Dear ${full_name},\n\nYour application has been received.\nReference Code: ${reference_code}\nMatric Number (temporary): ${matric_number}\n\nYou can print confirmation using your reference code and phone number.\n\nRegards,\nAdmissions`
    }).catch(e => console.error('Email error', e));

    // TODO: send SMS via Twilio (not included here)

    return res.json({ success: true, applicantId, matric_number, reference_code });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Upload failed' });
  }
});

// Endpoint to run screening and select top applicants based on criteria
// GET /api/screening/run
app.get('/api/screening/run', async (req, res) => {
  // Protective: In production this should be admin-only
  try {
    // Get criteria
    const criteria = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM admission_criteria WHERE id = 1', (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    const applicants = await new Promise((resolve, reject) => {
      db.all(`SELECT a.id, a.full_name, a.jamb_score, a.jamb_reg, a.ssce_reg FROM applicants a WHERE a.jamb_score >= ?`, [criteria.min_jamb_score], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    const scores = [];
    for (const row of applicants) {
      const subs = await new Promise((resolve, reject) => {
        db.all(`SELECT subject_name, grade FROM applicant_subjects WHERE applicant_id = ?`, [row.id], (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      });
      // map grades
      const subjectPoints = subs.map(s => ({ name: s.subject_name, pts: gradePoints(s.grade) }));
      // find maths and english
      const math = subjectPoints.find(s => /math/i.test(s.name)) || { pts: 0 };
      const eng = subjectPoints.find(s => /eng/i.test(s.name)) || { pts: 0 };
      // get other subjects points excluding math & eng
      const others = subjectPoints.filter(s => !/math/i.test(s.name) && !/eng/i.test(s.name)).map(s => s.pts);
      others.sort((a,b)=>b-a);
      const best6 = others.slice(0,6);
      const totalPoints = math.pts + eng.pts + best6.reduce((s,v)=>s+v,0);
      const ssce_pct = (totalPoints / (6*8)) * 100; // 48 max
      const jamb_pct = Math.min(100, (row.jamb_score || 0) / 400 * 100);
      const total = 0.6 * ssce_pct + 0.4 * jamb_pct;
      scores.push({ applicantId: row.id, total, full_name: row.full_name, jamb_reg: row.jamb_reg, ssce_reg: row.ssce_reg });
    }

    scores.sort((a,b) => b.total - a.total);
    const admitted = scores.slice(0, criteria.max_admissions);

    // persist in admissions table
    for (const item of admitted) {
      const appData = await new Promise((resolve, reject) => {
        db.get(`SELECT course_of_interest, matric_number, jamb_reg, ssce_reg FROM applicants WHERE id=?`, [item.applicantId], (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });
      await new Promise((resolve, reject) => {
        db.run(`INSERT OR REPLACE INTO admissions (applicant_id, admitted, admission_date, course, matric_number, jamb_reg, ssce_reg) VALUES (?, 1, datetime('now'), ?, ?, ?, ?)`, 
          [item.applicantId, appData.course_of_interest, appData.matric_number, appData.jamb_reg, appData.ssce_reg], function(err) {
          if (err) reject(err);
          else resolve();
        });
      });
    }

    return res.json({ admittedCount: admitted.length, admitted, criteria: { minJamb: criteria.min_jamb_score, maxAdmissions: criteria.max_admissions } });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Screening failed' });
  }
});

// Endpoint for admitted applicants to accept admission and generate remit/payment "authorization"
// POST /api/admissions/accept
app.post('/api/admissions/accept', async (req, res) => {
  // expected body: { applicant_id, reference_code, phone }
  // Return remita auth (simulated) and create payment row
  const { applicant_id, reference_code, phone } = req.body;
  if (!applicant_id || !reference_code) return res.status(400).json({ error: 'Missing' });

  try {
    const app = await new Promise((resolve, reject) => {
      db.get(`SELECT a.*, ad.admitted FROM applicants a LEFT JOIN admissions ad ON ad.applicant_id=a.id WHERE a.id=?`, [applicant_id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    if (!app) return res.status(404).json({ error: 'Applicant not found' });
    if (!app.admitted) return res.status(400).json({ error: 'Not admitted' });

    // generate remit ref and payment record
    const remit_ref = `REMIT${Date.now().toString().slice(-8)}`;
    const amount = 50000.00; // sample school fees, change as needed
    const payment_id = await new Promise((resolve, reject) => {
      db.run(`INSERT INTO payments (applicant_id, amount, remit_ref, gateway, paid) VALUES (?, ?, ?, ?, 0)`, [applicant_id, amount, remit_ref, 'remita'], function(err) {
        if (err) reject(err);
        else resolve(this.lastID);
      });
    });

    // TODO: call real Remita API to generate payment instruction and redirect URL
    return res.json({ success: true, remit_ref, amount, payment_id });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Could not create payment' });
  }
});

// GET /api/stats - Get application statistics
app.get('/api/stats', async (req, res) => {
  try {
    const totalApplicants = await new Promise((resolve, reject) => {
      db.get('SELECT COUNT(*) as count FROM applicants', (err, row) => {
        if (err) reject(err);
        else resolve(row.count);
      });
    });
    const admittedCount = await new Promise((resolve, reject) => {
      db.get('SELECT COUNT(*) as count FROM admissions WHERE admitted = 1', (err, row) => {
        if (err) reject(err);
        else resolve(row.count);
      });
    });
    const pendingCount = await new Promise((resolve, reject) => {
      db.get('SELECT COUNT(*) as count FROM applicants WHERE id NOT IN (SELECT applicant_id FROM admissions)', (err, row) => {
        if (err) reject(err);
        else resolve(row.count);
      });
    });
    res.json({
      totalApplicants: parseInt(totalApplicants),
      admitted: parseInt(admittedCount),
      pending: parseInt(pendingCount)
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// POST /api/login
app.post('/api/login', async (req, res) => {
  const { identifier, password, role } = req.body;
  try {
    let user = null;
    if (role === 'admin') {
      // Check users table for admin
      const adminUser = await new Promise((resolve, reject) => {
        db.get('SELECT id, username, password_hash FROM users WHERE username = ? AND role = ?', [identifier, 'admin'], (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });
      
      if (adminUser) {
        const isValidPassword = await bcrypt.compare(password, adminUser.password_hash);
        console.log('Password check result:', isValidPassword);
        if (isValidPassword) {
          user = { id: adminUser.id, full_name: adminUser.username };
        }
      }
    } else if (role === 'applicant') {
      // Check applicants table with reference_code and phone
      user = await new Promise((resolve, reject) => {
        db.get('SELECT * FROM applicants WHERE reference_code = ? AND phone = ?', [identifier, password], (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });
    } else if (role === 'lecturer') {
      // Check lecturers table
      user = await new Promise((resolve, reject) => {
        db.get('SELECT * FROM lecturers WHERE username = ?', [identifier], async (err, row) => {
          if (err) reject(err);
          else if (row) {
            // Verify password
            const isValidPassword = await bcrypt.compare(password, row.password_hash);
            if (isValidPassword) {
              resolve({ id: row.id, full_name: row.username, course_id: row.course_id, department_id: row.department_id });
            } else {
              resolve(null);
            }
          } else {
            resolve(null);
          }
        });
      });
    } else if (role === 'student' || role === 'new_student') {
      // Check applicants with matric_number and phone
      user = await new Promise((resolve, reject) => {
        db.get('SELECT * FROM applicants WHERE matric_number = ? AND phone = ?', [identifier, password], (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });
    }

    if (user) {
      // Generate JWT
      const token = jwt.sign({ id: user.id, identifier, role, username: user.full_name }, process.env.JWT_SECRET || 'northward_default_jwt_secret_2026', { expiresIn: '24h' });
      res.json({ token, role, user: { name: user.full_name } });
    } else {
      res.status(401).json({ error: 'Invalid credentials' });
    }
  } catch (e) {
    console.error('Login error:', e);
    res.status(500).json({ error: 'Login failed' });
  }
});

// POST /api/admin/criteria
app.post('/api/admin/criteria', async (req, res) => {
  // TODO: Add admin authentication middleware
  const { minJambScore, maxAdmissions } = req.body;
  try {
    await new Promise((resolve, reject) => {
      db.run('UPDATE admission_criteria SET min_jamb_score = ?, max_admissions = ?, updated_at = datetime("now") WHERE id = 1', [minJambScore, maxAdmissions], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    res.json({ message: 'Admission criteria updated successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to update criteria' });
  }
});

// POST /api/admin/results
app.post('/api/admin/results', async (req, res) => {
  // TODO: Add admin authentication middleware
  const { matric, courseCode, semester, caScore, examScore } = req.body;
  try {
    // Find student by matric
    const student = await new Promise((resolve, reject) => {
      db.get('SELECT id FROM applicants WHERE matric_number = ?', [matric], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    if (!student) return res.status(404).json({ error: 'Student not found' });

    // Find course by code
    const course = await new Promise((resolve, reject) => {
      db.get('SELECT id FROM courses WHERE code = ?', [courseCode], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    if (!course) return res.status(404).json({ error: 'Course not found' });

    // Insert or update result
    await new Promise((resolve, reject) => {
      db.run(`INSERT OR REPLACE INTO student_course_registrations (student_id, course_id, semester, ca_score, exam_score) 
              VALUES (?, ?, ?, ?, ?)`, [student.id, course.id, semester, caScore, examScore], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    res.json({ message: 'Result submitted successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to submit result' });
  }
});

// GET /api/admin/applicants
app.get('/api/admin/applicants', async (req, res) => {
  // TODO: Add admin authentication middleware
  try {
    const applicants = await new Promise((resolve, reject) => {
      db.all(`SELECT a.*, ad.admitted, ad.accepted, ad.matric_number FROM applicants a 
              LEFT JOIN admissions ad ON ad.applicant_id = a.id 
              ORDER BY a.created_at DESC`, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ applicants });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get applicants' });
  }
});

// POST /api/admin/admit
app.post('/api/admin/admit', async (req, res) => {
  // TODO: Add admin authentication middleware
  const { applicantId } = req.body;
  try {
    // Get applicant details
    const applicant = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM applicants WHERE id = ?', [applicantId], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!applicant) return res.status(404).json({ error: 'Applicant not found' });
    
    // Insert or update admission (without matric number until accepted)
    await new Promise((resolve, reject) => {
      db.run(`INSERT OR REPLACE INTO admissions (applicant_id, admitted, admission_date, course, jamb_reg, ssce_reg) 
              VALUES (?, 1, datetime('now'), ?, ?, ?)`, 
        [applicantId, applicant.course_of_interest, applicant.jamb_reg, applicant.ssce_reg], 
        function(err) {
          if (err) reject(err);
          else resolve();
        });
    });
    
    res.json({ message: 'Applicant admitted successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to admit applicant' });
  }
});

// DELETE /api/admin/applicant/:id
app.delete('/api/admin/applicant/:id', async (req, res) => {
  // TODO: Add admin authentication middleware
  const applicantId = req.params.id;
  try {
    // Delete from related tables first (due to foreign keys)
    await new Promise((resolve, reject) => {
      db.run('DELETE FROM applicant_subjects WHERE applicant_id = ?', [applicantId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    await new Promise((resolve, reject) => {
      db.run('DELETE FROM admissions WHERE applicant_id = ?', [applicantId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    await new Promise((resolve, reject) => {
      db.run('DELETE FROM payments WHERE applicant_id = ?', [applicantId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    // Delete the applicant
    await new Promise((resolve, reject) => {
      db.run('DELETE FROM applicants WHERE id = ?', [applicantId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    res.json({ message: 'Applicant deleted successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to delete applicant' });
  }
});

// POST /api/admin/change-password
app.post('/api/admin/change-password', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    
    const { currentPassword, newPassword } = req.body;
    
    // Get current admin user
    const adminUser = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM users WHERE id = ?', [payload.id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!adminUser) return res.status(404).json({ error: 'Admin user not found' });
    
    // Verify current password
    const isValidPassword = await bcrypt.compare(currentPassword, adminUser.password_hash);
    if (!isValidPassword) return res.status(400).json({ error: 'Current password is incorrect' });
    
    // Hash new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 10);
    
    // Update password
    await new Promise((resolve, reject) => {
      db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hashedNewPassword, payload.id], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    res.json({ message: 'Password changed successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// GET /api/admin/lecturers
app.get('/api/admin/lecturers', async (req, res) => {
  try {
    const lecturers = await new Promise((resolve, reject) => {
      db.all(`
        SELECT l.*, c.code as course_code, c.title as course_title, d.name as department_name
        FROM lecturers l
        LEFT JOIN courses c ON l.course_id = c.id
        LEFT JOIN departments d ON l.department_id = d.id
        ORDER BY l.created_at DESC
      `, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ lecturers });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get lecturers' });
  }
});

// POST /api/admin/lecturers
app.post('/api/admin/lecturers', async (req, res) => {
  const { courseCode, password, email, phone } = req.body;
  
  try {
    // Get course and department info
    const course = await new Promise((resolve, reject) => {
      db.get('SELECT id, department_id FROM courses WHERE code = ?', [courseCode], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!course) return res.status(404).json({ error: 'Course not found' });
    
    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Create lecturer account
    await new Promise((resolve, reject) => {
      db.run('INSERT INTO lecturers (username, password_hash, course_id, department_id, email, phone) VALUES (?, ?, ?, ?, ?, ?)',
        [courseCode, hashedPassword, course.id, course.department_id, email, phone], function(err) {
          if (err) reject(err);
          else resolve();
        });
    });
    
    res.json({ message: 'Lecturer account created successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to create lecturer account' });
  }
});

// DELETE /api/admin/lecturers/:id
app.delete('/api/admin/lecturers/:id', async (req, res) => {
  const lecturerId = req.params.id;
  try {
    await new Promise((resolve, reject) => {
      db.run('DELETE FROM lecturers WHERE id = ?', [lecturerId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    res.json({ message: 'Lecturer deleted successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to delete lecturer' });
  }
});

// GET /api/admin/courses/:department/:semester/:session
app.get('/api/admin/courses/:department/:semester/:session', async (req, res) => {
  const { department, semester, session } = req.params;
  
  try {
    const courses = await new Promise((resolve, reject) => {
      db.all(`
        SELECT DISTINCT c.id, c.code, c.title, c.credit_unit, COUNT(scr.student_id) as student_count
        FROM courses c
        JOIN departments d ON c.department_id = d.id
        LEFT JOIN student_course_registrations scr ON c.id = scr.course_id AND scr.session = ? AND scr.semester = ?
        WHERE d.name = ?
        GROUP BY c.id, c.code, c.title, c.credit_unit
        HAVING student_count > 0
        ORDER BY c.code
      `, [session, semester, department], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ courses });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get courses' });
  }
});

// GET /api/admin/course-students/:courseId/:semester/:session
app.get('/api/admin/course-students/:courseId/:semester/:session', async (req, res) => {
  const { courseId, semester, session } = req.params;
  
  try {
    const students = await new Promise((resolve, reject) => {
      db.all(`
        SELECT scr.id, scr.ca_score, scr.exam_score, scr.total_score, scr.grade,
               a.full_name, a.matric_number, a.email
        FROM student_course_registrations scr
        JOIN applicants a ON scr.student_id = a.id
        WHERE scr.course_id = ? AND scr.session = ? AND scr.semester = ?
        ORDER BY a.full_name
      `, [courseId, session, semester], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ students });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get course students' });
  }
});

// POST /api/admin/input-results
app.post('/api/admin/input-results', async (req, res) => {
  const { courseId, semester, session, results } = req.body;
  
  try {
    for (const result of results) {
      const { registrationId, examScore } = result;
      
      // Get current CA score
      const current = await new Promise((resolve, reject) => {
        db.get('SELECT ca_score FROM student_course_registrations WHERE id = ?', [registrationId], (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      });
      
      const caScore = current ? current.ca_score : 0;
      const totalScore = caScore + examScore;
      const grade = calculateGrade(totalScore);
      
      await new Promise((resolve, reject) => {
        db.run('UPDATE student_course_registrations SET exam_score = ?, total_score = ?, grade = ? WHERE id = ?',
          [examScore, totalScore, grade, registrationId], function(err) {
            if (err) reject(err);
            else resolve();
          });
      });
    }
    
    res.json({ message: 'Results updated successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to update results' });
  }
});

// Helper function to calculate grade
function calculateGrade(totalScore) {
  if (totalScore >= 70) return 'A';
  if (totalScore >= 60) return 'B';
  if (totalScore >= 50) return 'C';
  if (totalScore >= 40) return 'D';
  return 'F';
}

// Helper function to get grade points
function getGradePoint(grade) {
  const gradePoints = { 'A': 5, 'B': 4, 'C': 3, 'D': 2, 'F': 0 };
  return gradePoints[grade] || 0;
}

// GET /api/admin/export-results/:department/:semester/:session
app.get('/api/admin/export-results/:department/:semester/:session', async (req, res) => {
  const { department, semester, session } = req.params;
  
  try {
    // Get all results for the department/semester/session
    const results = await new Promise((resolve, reject) => {
      db.all(`
        SELECT a.matric_number, a.full_name, a.email,
               c.code as course_code, c.title as course_title, c.credit_unit,
               scr.ca_score, scr.exam_score, scr.total_score, scr.grade,
               d.name as department_name
        FROM student_course_registrations scr
        JOIN applicants a ON scr.student_id = a.id
        JOIN courses c ON scr.course_id = c.id
        JOIN departments d ON c.department_id = d.id
        WHERE d.name = ? AND scr.session = ? AND scr.semester = ?
        ORDER BY a.matric_number, c.code
      `, [department, session, semester], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    // Calculate GPA for each student
    const studentGPAs = {};
    results.forEach(result => {
      const matric = result.matric_number;
      if (!studentGPAs[matric]) {
        studentGPAs[matric] = { totalPoints: 0, totalCredits: 0, courses: [] };
      }
      
      const gradePoint = getGradePoint(result.grade);
      studentGPAs[matric].totalPoints += gradePoint * result.credit_unit;
      studentGPAs[matric].totalCredits += result.credit_unit;
      studentGPAs[matric].courses.push(result);
    });

    // Create Excel data
    const excelData = [];
    Object.keys(studentGPAs).forEach(matric => {
      const studentData = studentGPAs[matric];
      const gpa = studentData.totalCredits > 0 ? (studentData.totalPoints / studentData.totalCredits).toFixed(2) : 0;
      
      studentData.courses.forEach(course => {
        excelData.push({
          'Matric Number': matric,
          'Full Name': course.full_name,
          'Email': course.email,
          'Course Code': course.course_code,
          'Course Title': course.course_title,
          'Credit Units': course.credit_unit,
          'Test Score': course.ca_score,
          'Exam Score': course.exam_score,
          'Total Score': course.total_score,
          'Grade': course.grade,
          'GPA': gpa
        });
      });
    });

    // Generate Excel file
    const XLSX = require('xlsx');
    const ws = XLSX.utils.json_to_sheet(excelData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Results');
    
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=results_${department}_${session}_sem${semester}.xlsx`);
    res.send(buffer);
    
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to export results' });
  }
});

// GET /api/admin/courses/:department/:semester/:year
app.get('/api/admin/courses/:department/:semester/:year', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    
    const { department, semester, year } = req.params;
    
    const courses = await new Promise((resolve, reject) => {
      db.all(`
        SELECT c.id, c.code, c.title, c.credit_unit, c.level
        FROM courses c
        JOIN departments d ON c.department_id = d.id
        WHERE d.name = ? AND c.semester = ? AND c.level = ?
        ORDER BY c.code
      `, [department, semester, year], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ courses });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get courses' });
  }
});

// POST /api/admin/courses
app.post('/api/admin/courses', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    
    const { department, year, semester, code, title, credits } = req.body;
    
    // Get department id
    const dept = await new Promise((resolve, reject) => {
      db.get('SELECT id FROM departments WHERE name = ?', [department], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!dept) return res.status(404).json({ error: 'Department not found' });
    
    // Insert course
    await new Promise((resolve, reject) => {
      db.run('INSERT INTO courses (department_id, code, title, credit_unit, level, semester) VALUES (?, ?, ?, ?, ?, ?)',
        [dept.id, code, title, credits, year, semester], function(err) {
          if (err) reject(err);
          else resolve();
        });
    });
    
    res.json({ message: 'Course added successfully' });
  } catch (e) {
    console.error(e);
    if (e.message.includes('UNIQUE constraint failed')) {
      res.status(400).json({ error: 'Course code already exists' });
    } else {
      res.status(500).json({ error: 'Failed to add course' });
    }
  }
});

// DELETE /api/admin/courses/:courseId
app.delete('/api/admin/courses/:courseId', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    
    const { courseId } = req.params;
    
    // Check if course has registrations
    const registrations = await new Promise((resolve, reject) => {
      db.get('SELECT COUNT(*) as count FROM student_course_registrations WHERE course_id = ?', [courseId], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (registrations.count > 0) {
      return res.status(400).json({ error: 'Cannot delete course with existing registrations' });
    }
    
    // Delete course
    await new Promise((resolve, reject) => {
      db.run('DELETE FROM courses WHERE id = ?', [courseId], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    res.json({ message: 'Course removed successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to remove course' });
  }
});

// GET /api/admin/failed-students/:department/:semester/:session/:year
app.get('/api/admin/failed-students/:department/:semester/:session/:year', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    
    const { department, semester, session, year } = req.params;
    
    const students = await new Promise((resolve, reject) => {
      db.all(`
        SELECT a.full_name, a.matric_number, c.code as course_code, c.title as course_title, 
               scr.total_score, scr.grade, scr.semester, scr.session
        FROM student_course_registrations scr
        JOIN courses c ON scr.course_id = c.id
        JOIN applicants a ON scr.student_id = a.id
        JOIN departments d ON c.department_id = d.id
        WHERE d.name = ? AND scr.semester = ? AND scr.session = ? AND c.level = ? 
          AND (scr.grade = 'F' OR scr.total_score < 40)
        ORDER BY a.matric_number, c.code
      `, [department, semester, session, year], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ students });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get failed students' });
  }
});

// POST /api/lecturer/change-password
app.post('/api/lecturer/change-password', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'lecturer') return res.status(403).json({ error: 'Lecturer access required' });
    
    const { currentPassword, newPassword } = req.body;
    
    // Get current lecturer
    const lecturer = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM lecturers WHERE id = ?', [payload.id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!lecturer) return res.status(404).json({ error: 'Lecturer not found' });
    
    // Verify current password
    const isValidPassword = await bcrypt.compare(currentPassword, lecturer.password_hash);
    if (!isValidPassword) return res.status(400).json({ error: 'Current password is incorrect' });
    
    // Hash new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 10);
    
    // Update password
    await new Promise((resolve, reject) => {
      db.run('UPDATE lecturers SET password_hash = ? WHERE id = ?', [hashedNewPassword, payload.id], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    res.json({ message: 'Password changed successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// GET /api/lecturer/course-students/:semester/:session
app.get('/api/lecturer/course-students/:semester/:session', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  const { semester, session } = req.params;
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'lecturer') return res.status(403).json({ error: 'Lecturer access required' });
    
    // Get lecturer's course
    const lecturer = await new Promise((resolve, reject) => {
      db.get('SELECT course_id FROM lecturers WHERE id = ?', [payload.id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!lecturer) return res.status(404).json({ error: 'Lecturer not found' });
    
    const students = await new Promise((resolve, reject) => {
      db.all(`
        SELECT scr.id, scr.ca_score, scr.exam_score, scr.total_score, scr.grade,
               a.full_name, a.matric_number, a.email
        FROM student_course_registrations scr
        JOIN applicants a ON scr.student_id = a.id
        WHERE scr.course_id = ? AND scr.session = ? AND scr.semester = ?
        ORDER BY a.full_name
      `, [lecturer.course_id, session, semester], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ students });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get course students' });
  }
});

// POST /api/lecturer/input-results
app.post('/api/lecturer/input-results', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  const { semester, session, results } = req.body;
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'lecturer') return res.status(403).json({ error: 'Lecturer access required' });
    
    for (const result of results) {
      const { registrationId, caScore, examScore } = result;
      
      const totalScore = caScore + examScore;
      const grade = calculateGrade(totalScore);
      
      await new Promise((resolve, reject) => {
        db.run('UPDATE student_course_registrations SET ca_score = ?, exam_score = ?, total_score = ?, grade = ? WHERE id = ?',
          [caScore, examScore, totalScore, grade, registrationId], function(err) {
            if (err) reject(err);
            else resolve();
          });
      });
    }
    
    res.json({ message: 'Results updated successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to update results' });
  }
});

// GET /api/student/results
app.get('/api/student/results', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'student') return res.status(403).json({ error: 'Student access required' });
    
    const results = await new Promise((resolve, reject) => {
      db.all(`
        SELECT scr.session, scr.semester, scr.ca_score, scr.exam_score, scr.total_score, scr.grade,
               c.code, c.title, c.credit_unit, d.name as department_name
        FROM student_course_registrations scr
        JOIN courses c ON scr.course_id = c.id
        JOIN departments d ON c.department_id = d.id
        WHERE scr.student_id = ?
        ORDER BY scr.session DESC, scr.semester DESC, c.code
      `, [payload.id], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ results });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get results' });
  }
});

// Student API endpoints
app.get('/api/applicant/status', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'applicant') return res.status(403).json({ error: 'Applicant access required' });
    
    // Get admission status
    const admission = await new Promise((resolve, reject) => {
      db.get(`
        SELECT a.*, ad.admitted, ad.admission_date, ad.course, ad.matric_number, ad.accepted, ad.accepted_date
        FROM applicants a
        LEFT JOIN admissions ad ON a.id = ad.applicant_id
        WHERE a.id = ?
      `, [payload.id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!admission) return res.status(404).json({ error: 'Applicant not found' });
    
    res.json({
      status: admission.admitted ? (admission.accepted === null ? 'admitted_pending' : admission.accepted ? 'accepted' : 'rejected') : 'pending',
      admission: admission.admitted ? {
        date: admission.admission_date,
        course: admission.course,
        matricNumber: admission.matric_number,
        accepted: admission.accepted,
        acceptedDate: admission.accepted_date
      } : null
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get status' });
  }
});

// POST /api/admission/accept
app.post('/api/admission/accept', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'applicant') return res.status(403).json({ error: 'Applicant access required' });
    
    // Get applicant details
    const applicant = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM applicants WHERE id = ?', [payload.id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!applicant) return res.status(404).json({ error: 'Applicant not found' });
    
    // Check if admitted
    const admission = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM admissions WHERE applicant_id = ? AND admitted = 1', [payload.id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!admission) return res.status(400).json({ error: 'No admission offer found' });
    
    // Generate matric number if not exists
    let matricNumber = admission.matric_number;
    if (!matricNumber) {
      const year = new Date().getFullYear();
      const randomNum = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
      matricNumber = `NWU/${year}/${randomNum}`;
    }
    
    // Update admission with acceptance and matric number
    await new Promise((resolve, reject) => {
      db.run('UPDATE admissions SET accepted = 1, accepted_date = datetime("now"), matric_number = ? WHERE applicant_id = ?', 
        [matricNumber, payload.id], function(err) {
          if (err) reject(err);
          else resolve();
        });
    });
    
    // Update applicant with matric number
    await new Promise((resolve, reject) => {
      db.run('UPDATE applicants SET matric_number = ? WHERE id = ?', [matricNumber, payload.id], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });
    
    res.json({ message: 'Admission accepted successfully', matricNumber });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to accept admission' });
  }
});

// POST /api/admission/reject
app.post('/api/admission/reject', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'applicant') return res.status(403).json({ error: 'Applicant access required' });
    
    // Update admission with rejection
    await new Promise((resolve, reject) => {
      db.run('UPDATE admissions SET accepted = 0, accepted_date = datetime("now") WHERE applicant_id = ?', 
        [payload.id], function(err) {
          if (err) reject(err);
          else resolve();
        });
    });
    
    res.json({ message: 'Admission rejected' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to reject admission' });
  }
});

// Student API endpoints
// GET /api/student/info
app.get('/api/student/info', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const student = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM applicants WHERE matric_number = ?', [payload.identifier], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!student) return res.status(404).json({ error: 'Student not found' });
    
    res.json(student);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get student info' });
  }
});

// GET /api/student/status
app.get('/api/student/status', async (req, res) => {
  // TODO: Add JWT verification middleware
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const student = await new Promise((resolve, reject) => {
      db.get('SELECT a.*, ad.admitted, ad.course FROM applicants a LEFT JOIN admissions ad ON ad.applicant_id = a.id WHERE a.matric_number = ?', [payload.identifier], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!student) return res.status(404).json({ error: 'Student not found' });
    
    res.json({
      admitted: !!student.admitted,
      course: student.course,
      matric: student.matric_number
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get status' });
  }
});

// GET /api/student/payments
app.get('/api/student/payments', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const payments = await new Promise((resolve, reject) => {
      db.all('SELECT * FROM payments WHERE applicant_id = (SELECT id FROM applicants WHERE matric_number = ?) ORDER BY created_at DESC', [payload.identifier], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ payments });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get payments' });
  }
});

// GET /api/student/receipt/:paymentId
app.get('/api/student/receipt/:paymentId', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const receipt = await new Promise((resolve, reject) => {
      db.get(`SELECT p.*, a.full_name, a.matric_number FROM payments p 
              JOIN applicants a ON p.applicant_id = a.id 
              WHERE p.id = ? AND a.matric_number = ?`, [req.params.paymentId, payload.identifier], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!receipt) return res.status(404).json({ error: 'Receipt not found' });
    
    res.json({ receipt });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get receipt' });
  }
});

// GET /api/student/courses
app.get('/api/student/courses', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const courses = await new Promise((resolve, reject) => {
      db.all('SELECT * FROM courses ORDER BY code', (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ courses });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get courses' });
  }
});

// POST /api/student/register
app.post('/api/student/register', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const { semester, courseIds } = req.body;
    
    const student = await new Promise((resolve, reject) => {
      db.get('SELECT id FROM applicants WHERE matric_number = ?', [payload.identifier], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
    
    if (!student) return res.status(404).json({ error: 'Student not found' });
    
    for (const courseId of courseIds) {
      await new Promise((resolve, reject) => {
        db.run('INSERT OR IGNORE INTO student_course_registrations (student_id, course_id, semester) VALUES (?, ?, ?)', 
          [student.id, courseId, semester], function(err) {
          if (err) reject(err);
          else resolve();
        });
      });
    }
    
    res.json({ message: 'Courses registered successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to register courses' });
  }
});

// GET /api/student/semesters
app.get('/api/student/semesters', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const semesters = await new Promise((resolve, reject) => {
      db.all(`SELECT DISTINCT semester FROM student_course_registrations scr 
              JOIN applicants a ON scr.student_id = a.id 
              WHERE a.matric_number = ? ORDER BY semester DESC`, [payload.identifier], (err, rows) => {
        if (err) reject(err);
        else resolve(rows.map(r => r.semester));
      });
    });
    
    res.json({ semesters });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get semesters' });
  }
});

// GET /api/student/results
app.get('/api/student/results', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const { semester } = req.query;
    
    const results = await new Promise((resolve, reject) => {
      db.all(`SELECT c.code as course_code, c.title, scr.ca_score, scr.exam_score 
              FROM student_course_registrations scr 
              JOIN courses c ON scr.course_id = c.id 
              JOIN applicants a ON scr.student_id = a.id 
              WHERE a.matric_number = ? AND scr.semester = ? AND (scr.ca_score IS NOT NULL OR scr.exam_score IS NOT NULL)`, 
        [payload.identifier, semester], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
    
    res.json({ results });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get results' });
  }
});

// POST /api/hostel/book
app.post('/api/hostel/book', async (req, res) => {
  const { matricNumber, jambPhone, session, block, room, items } = req.body;

  try {
    // Check if student exists
    const student = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM applicants WHERE matric_number = ?', [matricNumber], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!student) {
      return res.status(404).json({ error: 'Student not found. Please check your matric number.' });
    }

    // Check if phone number matches
    if (student.phone !== jambPhone) {
      return res.status(400).json({ error: 'Phone number does not match our records.' });
    }

    // Check if already booked for this session
    const existingBooking = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM hostel_bookings WHERE matric_number = ? AND session = ?', [matricNumber, session], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (existingBooking) {
      return res.status(400).json({ error: 'You already have a booking for this session.' });
    }

    // Check if room is available
    const roomBooking = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM hostel_bookings WHERE block = ? AND room = ? AND session = ? AND status = "confirmed"', [block, room, session], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (roomBooking) {
      return res.status(400).json({ error: 'This room is already booked for this session.' });
    }

    // Create booking
    const bookingResult = await new Promise((resolve, reject) => {
      db.run('INSERT INTO hostel_bookings (matric_number, jamb_phone, session, block, room) VALUES (?, ?, ?, ?, ?)',
        [matricNumber, jambPhone, session, block, room], function(err) {
          if (err) reject(err);
          else resolve({ id: this.lastID });
        });
    });

    // Add rental items if any
    if (items && items.length > 0) {
      for (const item of items) {
        await new Promise((resolve, reject) => {
          db.run('INSERT INTO rental_items (booking_id, item_name, price) VALUES (?, ?, ?)',
            [bookingResult.id, item.item, item.price], function(err) {
              if (err) reject(err);
              else resolve();
            });
        });
      }
    }

    res.json({
      message: 'Booking submitted successfully',
      bookingId: bookingResult.id
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to process booking' });
  }
});

// GET /api/admin/hostel-bookings
app.get('/api/admin/hostel-bookings', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const bookings = await new Promise((resolve, reject) => {
      db.all(`
        SELECT hb.*, a.full_name,
               COALESCE(SUM(ri.price), 0) as items_total,
               GROUP_CONCAT(ri.item_name, ', ') as items_list
        FROM hostel_bookings hb
        JOIN applicants a ON hb.matric_number = a.matric_number
        LEFT JOIN rental_items ri ON hb.id = ri.booking_id
        GROUP BY hb.id
        ORDER BY hb.booking_date DESC
      `, (err, rows) => {
        if (err) reject(err);
        else resolve(rows.map(row => ({
          ...row,
          hostel_fee: row.block === 'A' ? 50000 : row.block === 'B' ? 40000 : row.block === 'C' ? 30000 : 25000
        })));
      });
    });

    res.json({ bookings });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get hostel bookings' });
  }
});

// GET /api/admin/hostel-bookings/:id
app.get('/api/admin/hostel-bookings/:id', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const { id } = req.params;

    const booking = await new Promise((resolve, reject) => {
      db.get(`
        SELECT hb.*, a.full_name
        FROM hostel_bookings hb
        JOIN applicants a ON hb.matric_number = a.matric_number
        WHERE hb.id = ?
      `, [id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    const items = await new Promise((resolve, reject) => {
      db.all('SELECT * FROM rental_items WHERE booking_id = ?', [id], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    res.json({ booking, items });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get booking details' });
  }
});

// POST /api/admin/hostel-bookings/:id/confirm
app.post('/api/admin/hostel-bookings/:id/confirm', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const { id } = req.params;

    await new Promise((resolve, reject) => {
      db.run('UPDATE hostel_bookings SET status = "confirmed" WHERE id = ?', [id], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });

    res.json({ message: 'Hostel booking confirmed successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to confirm booking' });
  }
});

// GET /api/admin/school-fees
app.get('/api/admin/school-fees', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const fees = await new Promise((resolve, reject) => {
      db.all(`
        SELECT p.*, a.full_name, a.matric_number
        FROM payments p
        JOIN applicants a ON p.applicant_id = a.id
        ORDER BY p.created_at DESC
      `, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    res.json({ fees: fees.map(fee => ({
      ...fee,
      status: fee.paid ? 'paid' : 'pending',
      session: '2025/2026' // Default session, can be made dynamic
    })) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get school fees' });
  }
});

// GET /api/admin/school-fees/:id
app.get('/api/admin/school-fees/:id', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const { id } = req.params;

    const fee = await new Promise((resolve, reject) => {
      db.get(`
        SELECT p.*, a.full_name, a.matric_number
        FROM payments p
        JOIN applicants a ON p.applicant_id = a.id
        WHERE p.id = ?
      `, [id], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    res.json({ fee });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get fee details' });
  }
});

// POST /api/admin/school-fees/:id/confirm
app.post('/api/admin/school-fees/:id/confirm', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });

    const { id } = req.params;

    await new Promise((resolve, reject) => {
      db.run('UPDATE payments SET paid = 1, verified_at = CURRENT_TIMESTAMP WHERE id = ?', [id], function(err) {
        if (err) reject(err);
        else resolve();
      });
    });

    res.json({ message: 'School fee payment confirmed successfully' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to confirm payment' });
  }
});

// GET /api/student/hostel-confirmation/:bookingId
app.get('/api/student/hostel-confirmation/:bookingId', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const { bookingId } = req.params;

    const booking = await new Promise((resolve, reject) => {
      db.get(`
        SELECT hb.*, a.full_name
        FROM hostel_bookings hb
        JOIN applicants a ON hb.matric_number = a.matric_number
        WHERE hb.id = ? AND hb.matric_number = ? AND hb.status = 'confirmed'
      `, [bookingId, payload.identifier], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found or not confirmed' });
    }

    const items = await new Promise((resolve, reject) => {
      db.all('SELECT * FROM rental_items WHERE booking_id = ?', [bookingId], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    const blockPrices = { A: 50000, B: 40000, C: 30000, D: 25000 };
    const hostelFee = blockPrices[booking.block];
    const itemsTotal = items.reduce((sum, item) => sum + item.price, 0);
    const totalAmount = hostelFee + itemsTotal;

    res.json({
      booking: {
        ...booking,
        hostel_fee: hostelFee,
        items_total: itemsTotal,
        total_amount: totalAmount
      },
      items
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get confirmation' });
  }
});

// GET /api/student/fee-receipt/:feeId
app.get('/api/student/fee-receipt/:feeId', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    const { feeId } = req.params;

    const fee = await new Promise((resolve, reject) => {
      db.get(`
        SELECT p.*, a.full_name, a.matric_number
        FROM payments p
        JOIN applicants a ON p.applicant_id = a.id
        WHERE p.id = ? AND a.matric_number = ? AND p.paid = 1
      `, [feeId, payload.identifier], (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

    if (!fee) {
      return res.status(404).json({ error: 'Payment not found or not confirmed' });
    }

    res.json({ fee });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get receipt' });
  }
});

// GET /api/student/hostel-bookings
app.get('/api/student/hostel-bookings', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'student') return res.status(403).json({ error: 'Student access required' });

    const bookings = await new Promise((resolve, reject) => {
      db.all(`
        SELECT hb.*, a.full_name, a.email,
               COALESCE(SUM(ri.price), 0) as items_total,
               GROUP_CONCAT(ri.item_name, ', ') as items_list
        FROM hostel_bookings hb
        JOIN applicants a ON hb.matric_number = a.matric_number
        LEFT JOIN rental_items ri ON hb.id = ri.booking_id
        WHERE hb.matric_number = ?
        GROUP BY hb.id
        ORDER BY hb.booking_date DESC
      `, [payload.identifier], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    // Calculate total amounts for each booking
    const bookingsWithTotals = bookings.map(booking => {
      const blockPrices = { A: 50000, B: 40000, C: 30000, D: 25000 };
      const hostelFee = blockPrices[booking.block];
      const itemsTotal = booking.items_total || 0;
      const totalAmount = hostelFee + itemsTotal;

      return {
        ...booking,
        hostel_fee: hostelFee,
        items_total: itemsTotal,
        total_amount: totalAmount
      };
    });

    res.json({ bookings: bookingsWithTotals });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get hostel bookings' });
  }
});

// GET /api/student/fee-receipts
app.get('/api/student/fee-receipts', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
    if (payload.role !== 'student') return res.status(403).json({ error: 'Student access required' });

    const payments = await new Promise((resolve, reject) => {
      db.all(`
        SELECT p.*, a.full_name, a.matric_number
        FROM payments p
        JOIN applicants a ON p.applicant_id = a.id
        WHERE a.matric_number = ? AND p.paid = 1
        ORDER BY p.created_at DESC
      `, [payload.identifier], (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

    res.json({ payments });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to get fee receipts' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, ()=> console.log(`Server running on port ${PORT}`));