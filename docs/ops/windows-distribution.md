# Windows ZIP package

Builds a ZIP that runs NexusOps on Windows without Docker. It needs Python and a reachable PostgreSQL.

## Packaged release flow

1. Build the frontend.
2. Copy the backend app files and runtime config into a release folder.
3. Set `backend/.env.package` to your PostgreSQL host.
4. Run the packaged launcher on the target machine.

## Runtime topology

- Browser -> local backend at `http://127.0.0.1:8000`
- Local backend -> PostgreSQL
- Backend serves the built SPA from `frontend-dist/`

## Security notes

- Keep database access server-side only.
- Use a dedicated backend DB account with minimum required privileges.
- Keep `CORS_ORIGINS` limited to the local packaged origin.
- Require TLS for the database connection.
- Enforce permissions in the backend, not the frontend.

## Build commands

```powershell
.\scripts\windows\build-release.ps1
```

The release folder will contain:

- `frontend-dist/`
- `backend/`
- `start-nexusops-package.ps1`

