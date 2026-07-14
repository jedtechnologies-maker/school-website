# NORTHWARD SCHOOLS AND MANAGEMENT SCIENCE — Admissions Web App (Sample)

This repository contains a sample full-stack web application for a university called
"NORTHWARD SCHOOLS AND MANAGEMENT SCIENCE". It implements:

- Landing page (Home) and pages: About, FAQ, Gallery, Departments, Hostel, Contact, Admission, Course Registration, Result Checker, Admin, Lecturer, Student, Applicant Registration, Hostel booking
- Applicant admission form (file upload + SSCE subjects + grades)
- Backend API (Node.js + Express) with PostgreSQL database
- Applicant creation, unique Matric Number + Reference Code generation
- Email & SMS sending placeholders (nodemailer + Twilio)
- Screening algorithm that picks the top 20 applicants based on SSCE (O-level) and JAMB scores
- Admin & Lecturer portals scaffolding (user creation, course upload, grades input)
- Hostel booking, item rental
- Payment authorization flow scaffold (Remita or other gateway) with sample endpoints & verification flow
- Authentication (JWT) for applicants, students, lecturers, admins
- Basic frontend templates and sample CSS

This is a sample/reference implementation scaffold. You should adapt and secure it before production (HTTPS, secrets management, validation, rate limit, CORS hardening, input sanitization, production database config, XSS/CSRF protections, secure file storage).

Prerequisites
- Node.js 18+
- PostgreSQL 12+
- (Optional) ngrok or domain + HTTPS for payment/webhooks

How to run (development)
1. Clone repository
2. Create a Postgres database (example: northward_db).
3. Copy .env.example to .env and fill values (DATABASE_URL, JWT_SECRET, EMAIL, TWILIO credentials, REMITA credentials)
4. Install dependencies
   npm install
5. Run DB migrations:
   psql $DATABASE_URL -f db/schema.sql
6. Start the server
   npm run dev
7. Open http://localhost:3000

Notes
- Payments and bank verification are simulated. Replace Remita placeholders with real integration and secure webhooks.
- Email & SMS use sample providers — configure real credentials.
- File uploads saved to /uploads (development). Consider cloud storage (S3) for production.

What's included (major files)
- server.js — Express server with API routes
- db/schema.sql — SQL schema for applicants, users, courses, departments, hostel, payments, grades
- public/ — frontend static site (landing page + admission form)
- public/admission.html and public/js/admission.js — applicant form and client-side submission
- utils/mail.js, utils/sms.js — placeholder integrations

Screening & admission algorithm (implemented):
- Map O-level grades to points (A1=6, B2=5, B3=4, C4=3, C5=2, C6=1)
- Sum points for 8 subjects (mathematics, English + best 6 other subjects)
- Normalize SSCE total to 100 (SSCE_score_pct)
- Normalize JAMB to 100 (JAMB_score_pct)
- TotalScore = 0.6 * SSCE_score_pct + 0.4 * JAMB_score_pct
- Top 20 by TotalScore are auto-admitted and notified

Contact
- Developer: sample placeholder