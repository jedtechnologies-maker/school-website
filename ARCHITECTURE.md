# Architecture & Important Notes

Tech stack (sample):
- Frontend: static HTML/CSS/JS (can be replaced with React/Vue)
- Backend: Node.js + Express
- Database: PostgreSQL
- File uploads: local /uploads (development). Use S3 or similar for production.
- Email: nodemailer (configure SMTP)
- SMS: Twilio (configure credentials)
- Payments: Remita (sample placeholders) — integrate real API in production
- Authentication: JWT + bcrypt for password hashing

Database highlights:
- applicants (main applicant data) + applicant_subjects (8 subjects)
- admissions (screening/admitted dataset)
- users table is generic for admin/lecturer/student accounts

Generating unique codes:
- Matric number: NWSMS/YY/00001 (based on applicant id)
- Reference code: REF + timestamp slice + random number

Screening:
- Grade points map (A1=6 ... C6=1)
- SSCE total computed from Maths + English + best 6 other subjects
- Combined score uses 60% weight for SSCE and 40% for JAMB (configurable)

Security & production concerns:
- Validate uploaded files (type, size), scan for malware.
- Use HTTPS.
- Secure JWT secrets, database credentials via environment variables.
- Rate limit endpoints to prevent abuse.
- Use prepared statements (pg library does this) — ensure no SQL injection via dynamic queries.
- Use verified payment callbacks (webhooks) and verify signature from payment gateway.

Next steps to complete the app:
- Implement authentication endpoints (register/login) for users.
- Build full admin dashboard for creating lecturers, uploading courses and credit units.
- Implement lecturer portal pages and endpoints for uploading CA/exams/attendance.
- Implement student portal pages: course registration, fee payment status, bank reference verification.
- Implement Remita (or chosen gateway) integration and webhook handlers for payment verification.
- Polish UI, add accessibility, responsive design, and image assets.

This sample gives a functional admission submission + screening flow and scaffolds the rest.