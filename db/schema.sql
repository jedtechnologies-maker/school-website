-- PostgreSQL schema for NORTHWARD SCHOOLS

-- Users (admin, lecturer, student/applicant)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(80) UNIQUE,
  password_hash TEXT,
  role VARCHAR(20) NOT NULL, -- 'admin', 'lecturer', 'student', 'applicant'
  email VARCHAR(200),
  phone VARCHAR(30),
  created_at TIMESTAMP DEFAULT now()
);

-- Applicants raw submissions
CREATE TABLE IF NOT EXISTS applicants (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(200) NOT NULL,
  jamb_reg VARCHAR(80) UNIQUE NOT NULL,
  jamb_score INT,
  ssce_type VARCHAR(20),
  ssce_reg VARCHAR(80),
  ssce_year INT,
  course_of_interest VARCHAR(100),
  dob DATE,
  email VARCHAR(200),
  state_of_origin VARCHAR(100),
  lga VARCHAR(100),
  address TEXT,
  phone VARCHAR(30),
  passport_path TEXT,
  matric_number VARCHAR(50) UNIQUE,
  reference_code VARCHAR(50) UNIQUE,
  created_at TIMESTAMP DEFAULT now()
);

-- SSCE subjects for applicant: 8 subjects
CREATE TABLE IF NOT EXISTS applicant_subjects (
  id SERIAL PRIMARY KEY,
  applicant_id INT REFERENCES applicants(id) ON DELETE CASCADE,
  subject_name VARCHAR(60) NOT NULL,
  grade VARCHAR(4) NOT NULL
);

-- Departments & Courses
CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS courses (
  id SERIAL PRIMARY KEY,
  department_id INT REFERENCES departments(id),
  code VARCHAR(20) UNIQUE NOT NULL,
  title VARCHAR(200),
  credit_unit INT NOT NULL,
  level INT DEFAULT 100
);

-- Academic records (GPA calculation)
CREATE TABLE IF NOT EXISTS student_course_registrations (
  id SERIAL PRIMARY KEY,
  student_id INT REFERENCES users(id),
  course_id INT REFERENCES courses(id),
  session VARCHAR(20),
  semester INT,
  ca_score INT,
  exam_score INT,
  attendance INT,
  created_at TIMESTAMP DEFAULT now()
);

-- Hostel rooms & bookings
CREATE TABLE IF NOT EXISTS hostel_rooms (
  id SERIAL PRIMARY KEY,
  block CHAR(1), -- A-D
  room_number INT,
  capacity INT DEFAULT 1,
  rent_amount NUMERIC(10,2),
  available BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS hostel_bookings (
  id SERIAL PRIMARY KEY,
  student_id INT REFERENCES users(id),
  room_id INT REFERENCES hostel_rooms(id),
  items JSONB DEFAULT '[]',
  status VARCHAR(20) DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT now()
);

-- Payments
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  student_id INT,
  applicant_id INT,
  amount NUMERIC(12,2),
  remit_ref VARCHAR(100),
  gateway VARCHAR(80),
  paid BOOLEAN DEFAULT false,
  created_at TIMESTAMP DEFAULT now(),
  verified_at TIMESTAMP
);

-- Screening results
CREATE TABLE IF NOT EXISTS admissions (
  id SERIAL PRIMARY KEY,
  applicant_id INT REFERENCES applicants(id),
  admitted BOOLEAN DEFAULT false,
  admission_date TIMESTAMP,
  course VARCHAR(120),
  matric_number VARCHAR(80),
  jamb_reg VARCHAR(80),
  ssce_reg VARCHAR(80)
);