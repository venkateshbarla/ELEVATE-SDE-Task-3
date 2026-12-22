# CredVault | ELEVATE-SDE-Task-3

Certificate issuing and verification backend for the ELEVATE SDE internship.
Uses **Node.js 24**, the built-in HTTP server and **SQLite**. No npm dependencies or database service are required.

## Start locally

Install Node.js 24 LTS. Open this directory in VS Code and use Terminal → New Terminal.

    node -v
    npm test
    npm start

Open http://127.0.0.1:8080 in your browser. Stop with Ctrl+C. If the port is busy use PORT=8090 npm start and open the new URL.

## Try the complete flow

1. Submit a request with a sample name, phone (7–15 digits), gender, city and state. Copy the APP- ID and track it.
2. Sign in with the local demo account **admin** / **ChangeMe123!**. Approve the pending application and copy the CERT- ID.
3. Verify it, revoke it in the admin panel and verify again. The certificate becomes Revoked while the application stays Approved.
4. Submit a second request and reject it with an optional reason. Track the second ID to see Rejected.

Alternatively import the JSON in postman/ and run the collection in order. It saves the IDs and token automatically. Each run creates two sample applications.

## API

Use JSON bodies. Send Authorization: Bearer TOKEN for all admin calls after login.

| Method | Path | Result |
| --- | --- | --- |
| POST | /api/applications | name, phone, gender, city, state → 201 with applicationId |
| GET | /api/applications/track/:applicationId | Name, status and submission time |
| GET | /api/certificates/verify/:certificateId | Name, phone, issue time and status |
| POST | /api/admin/login | username, password → bearer token |
| GET | /api/admin/applications | Application list |
| PATCH | /api/admin/applications/:applicationId/approve | Approved and a new certificateId |
| PATCH | /api/admin/applications/:applicationId/reject | Rejected, optional JSON reason |
| GET | /api/admin/certificates | Certificates with applicant details |
| GET | /api/admin/certificates/:certificateId/revoke | Revoked, as specified by Task 3 |

Errors include 400 for invalid fields, 401 for unauthorized access, 404 for unknown IDs, 409 for repeated decisions and 429 after repeated failed logins.

## Storage and configuration

SQLite creates data/credvault.sqlite on first start using schema.sql. Approval runs inside a transaction with a unique certificate per application. Passwords are salted and hashed with scrypt. Sessions expire in one hour or on restart. The page keeps its token in memory and drops it on sign-out. Tests use an isolated in-memory database.

Use fictional data only. This demo binds to loopback. For a private password set ADMIN_PASSWORD before the first start using a fresh database. Existing accounts retain their original password. ADMIN_USERNAME, PORT, CV_DB and CORS_ORIGIN are optional. The default frontend origin is http://localhost:5173. Keep database files and credentials out of Git. Before public deployment remove demo credentials, use TLS, review phone disclosure and replace the assignment's state-changing GET with PATCH.

## GitHub submission

Create an empty GitHub repository named ELEVATE-SDE-Task-3. From this folder, replace YOUR_USERNAME below with your actual GitHub username.

    git init
    git add .
    git commit -m "Implement CredVault certificate APIs and workflow tests"
    git branch -M main
    git remote add origin https://github.com/YOUR_USERNAME/ELEVATE-SDE-Task-3.git
    git push -u origin main

Submit the repository URL without the .git suffix. Check that the reviewer has access.
