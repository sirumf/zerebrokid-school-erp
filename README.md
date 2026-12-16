# Zerebrokid School ERP: attendance corrections

## Setup

1. Pre-Requisites
- Node.js 20.6+
- MySQL 8                 # server running and a username and password that can create databases

2. Clone the repository 
```bash
    git clone https://github.com/sirumf/zerebrokid-school-erp.git
    cd zerebrokid-erp
```

3. Set up the backend
```bash
    cd backend
    npm install
    copy .env.example .env     # Windows
    cp .env.example .env       # Mac or Linux
```
- Open .env file and set DB_USER, DB_PASSWORD and JWT_SECRET (any long random string, Ex: zerebrokidschoolerpjwt).

3. Create the database and start the API
```bash
    npm run seed        
    npm start
```
- Leave this terminal open.

4. Start the frontend in a second terminal, from the zerebrokid-erp folder
```bash
    cd frontend
    npm install
    npm run dev
```
- Open http://localhost:5173
- Login using the below credentials.

## Sample logins (password for all: Password123)
|        School         |    Role   |             Email            | Class |
|-----------------------|-----------|------------------------------|-------|
| Sunrise Public School | Principal | principal@sunrise.school     |       |
| Sunrise Public School | Teacher   | anil@sunrise.school          |  8-A  |
| Sunrise Public School | Teacher   | farah@sunrise.school         |  9-B  |
| Green Valley School   | Principal | principal@greenvalley.school |       |
| Green Valley School   | Teacher   | priya@greenvalley.school     |  8-A  |

## Database
- schools
- users (school_id, role, bcrypt password_hash)
- classes (school_id, teacher_id)
- students (school_id, class_id)
- attendance (school_id, student_id, date, status; one row per student per day)
- correction_requests (who and when, original and proposed status, reason, outcome, decider and time)
- audit_log (one row per request and per decision; the API never updates or deletes it)

Times are stored in UTC and shown in the browser's local time.

## Permission checks (all in backend/server.js)
- Every route except login needs a valid JWT. The token holds only the user id; role and school are loaded from the database.
- Teachers read and request corrections only for classes assigned to them, and see only their own requests.
- Principals see and decide only requests from their school. Teachers cannot call the decision route (403).
- A record or request outside your scope returns 404, so ids do not reveal that it exists.

## Data integrity
- A decision runs in one transaction and locks the request row (SELECT ... FOR UPDATE). A second click or a competing decision waits, sees it is no longer Pending, and gets 409.
- Attendance updates only if it still equals the original status.
- A unique generated column allows one pending request per attendance record.
- Request, decision, attendance change and audit row commit together or not at all.

## Why this stack
- React: two role-based screens that refresh after each action.
- Tailwind: the brand colours and fonts are defined once in index.css.
- Node and Express: one language on both sides, and a small API of 4 routes plus login.
- MySQL: transactions, row locks and foreign keys, which the decision rules depend on.
- JWT: no session table. The trade-off is that a token cannot be revoked before it expires (8 hours); deleting the user does block it.

## Other decisions
- The token is kept in sessionStorage. It is simple, but readable by injected scripts; an httpOnly cookie with CSRF protection is better for production.
- A rejected record can receive a new request. The rejected one stays closed.

## Unfinished
- No automated tests, login rate limiting or HTTPS setup.
- No screens to take attendance or manage users, classes or students (seed data only).
- No pagination, search or date filter.
- audit_log has no screen; read it with SQL.
- A principal's list does not refresh on its own; reload to see new requests.

## Manual check
1. As anil, request Rahul Sharma: Absent to Present. Attendance still shows Absent.
2. As the Sunrise principal, approve it. Attendance shows Present.
3. As the Green Valley principal, confirm the request is not listed.
4. Open one pending request in two tabs, approve in one and reject in the other. The second is refused.
