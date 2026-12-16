DROP TABLE IF EXISTS audit_log, correction_requests, attendance, students, classes, users, schools;
CREATE TABLE schools (id INT PRIMARY KEY, name VARCHAR(100) NOT NULL);
CREATE TABLE users (id INT PRIMARY KEY, school_id INT NOT NULL, name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE, password_hash VARCHAR(100) NOT NULL,
  role ENUM('teacher','principal') NOT NULL, FOREIGN KEY (school_id) REFERENCES schools(id));
CREATE TABLE classes (id INT PRIMARY KEY, school_id INT NOT NULL, teacher_id INT NOT NULL, name VARCHAR(20) NOT NULL,
  FOREIGN KEY (school_id) REFERENCES schools(id), FOREIGN KEY (teacher_id) REFERENCES users(id));
CREATE TABLE students (id INT PRIMARY KEY, school_id INT NOT NULL, class_id INT NOT NULL, name VARCHAR(100) NOT NULL,
  FOREIGN KEY (school_id) REFERENCES schools(id), FOREIGN KEY (class_id) REFERENCES classes(id));
CREATE TABLE attendance (id INT AUTO_INCREMENT PRIMARY KEY, school_id INT NOT NULL, student_id INT NOT NULL,
  date DATE NOT NULL, status ENUM('Present','Absent') NOT NULL, UNIQUE (student_id, date),
  FOREIGN KEY (school_id) REFERENCES schools(id), FOREIGN KEY (student_id) REFERENCES students(id));
CREATE TABLE correction_requests (id INT AUTO_INCREMENT PRIMARY KEY, school_id INT NOT NULL, attendance_id INT NOT NULL,
  requested_by INT NOT NULL, requested_at DATETIME NOT NULL,
  original_status ENUM('Present','Absent') NOT NULL, proposed_status ENUM('Present','Absent') NOT NULL,
  reason VARCHAR(500) NOT NULL, status ENUM('Pending','Approved','Rejected') NOT NULL DEFAULT 'Pending',
  decided_by INT NULL, decided_at DATETIME NULL,
  -- NULLs don't collide in a unique index, so this allows one PENDING request per record
  pending_key INT AS (IF(status='Pending', attendance_id, NULL)) STORED UNIQUE,
  FOREIGN KEY (school_id) REFERENCES schools(id), FOREIGN KEY (attendance_id) REFERENCES attendance(id),
  FOREIGN KEY (requested_by) REFERENCES users(id), FOREIGN KEY (decided_by) REFERENCES users(id));
CREATE TABLE audit_log (id INT AUTO_INCREMENT PRIMARY KEY, request_id INT NOT NULL, actor_id INT NOT NULL,
  action ENUM('Requested','Approved','Rejected') NOT NULL, at DATETIME NOT NULL,
  FOREIGN KEY (request_id) REFERENCES correction_requests(id), FOREIGN KEY (actor_id) REFERENCES users(id));
