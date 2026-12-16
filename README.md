# Quick Care Solution CRM

A Django REST API and React single-page application based on the supplied admin and user panel workflows. The app has its own database and account system; it does not connect to or import data from the live CRM.

## Stack

- Django 6 and Django REST Framework
- React and Vite
- SQLite for local development; PostgreSQL through `DATABASE_URL` for deployment
- Django session authentication with CSRF protection, role-based API permissions, a 12-character password policy, and sign-in throttling after repeated failures

## Local setup

Use Python 3.12+ and Node.js 20+.

In one terminal:

```powershell
cd backend
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 127.0.0.1:8000
```

The first superuser is automatically assigned the `ADMIN` CRM role. Choose a strong, unique password. Sign in to the Admin Panel at the address printed by Vite, then use **Add Employee** to create operator accounts. The app ships without preset credentials or sample customer data.

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Vite proxies `/api` to Django. Open the Vite address (normally `http://127.0.0.1:5173`).

## Panels and workflows

**Admin:** Dashboard, assign job, create booking, pending work, registered technicians, service catalog, data collection, add balance, active plans, technician payment history, daily active status, technician agreements, invoices, employee accounts, and profile/security settings.

**User/operator:** Dashboard, technician registration, technician directory, data collection, pending calls, assign calls, and active plans. Operator booking responses omit customer phone numbers; finance, staff administration, agreements, technician status changes, exports, and invoice management require the admin role.

**Technician:** Open `/tech-portal/` to register or sign in using a Technician ID and password. New self-registrations receive an automatically generated ID and start inactive. The portal provides a profile, assigned jobs, plan and wallet details, city-matched pending calls, and an availability control. Active technicians appear in the staff assignment picker and may accept an available pending call; setting inactive removes them from new assignments. Staff-created technician accounts can also sign in if a password was set during registration.

The **Services** tab manages service names and descriptions. Its active entries populate service pickers in technician registration, customer bookings, and invoices. Deactivating an entry hides it from new records while preserving its existing technician, booking, and invoice links. The service-catalog migration carries existing service names forward and seeds the catalog with the app's starter service categories.

The **Data Collection** tab is a shared manual-entry list for name, city, catalog service, and contact. Search works across those fields. Users can edit or delete their own entries; admins can manage all entries.

## Deployment notes

Set `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0`, `DJANGO_ALLOWED_HOSTS`, and `DJANGO_CSRF_TRUSTED_ORIGINS` for the real HTTPS host. Set `DATABASE_URL` to a PostgreSQL connection string. Build the frontend with `npm run build` and serve `frontend/dist` through the same HTTPS origin as Django, routing `/api` to the Django service. Configure the reverse proxy to preserve the HTTPS scheme. Never commit production secrets or use the development secret from `.env.example`.

Admin/static pages and API records are backed by Django models. Technician and employee passwords use Django password hashing; passwords are write-only and never returned by the API. Sessions use HTTP-only cookies, rotate at sign-in, expire after eight hours of inactivity, and are CSRF-protected. Authentication failures are limited per username and source address. This is an application foundation; before a public launch, add operational monitoring, scheduled database backups, TLS and proxy review, and a security review for the deployment environment.
