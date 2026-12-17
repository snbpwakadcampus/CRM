# How this CRM is maintained (read before changing anything)

**One master copy:** `YashInfoTech13/admission-crm`, branch `main`. Make every change here, and only here.

| Live site | Render account / workspace | Deploys from |
|---|---|---|
| yashinfotech-crm.onrender.com | Yash account → "My project" | `YashInfoTech13/admission-crm` (main), auto-deploy |
| snbp-crm.onrender.com (SBMSNBPWAKAD and other colleges) | SNBP's workspace | `snbpwakadcampus/CRM` (main), auto-deploy |

`snbpwakadcampus/CRM` is a **mirror only**. The GitHub Action `.github/workflows/sync-snbp.yml` copies every push to `main` here into it, and Render then deploys snbp-crm by itself. **Do not edit or upload files to snbpwakadcampus/CRM directly**, or they will be overwritten on the next sync.

Files that differ per site and are never copied: `README.md`, `render.yaml` (holds each site's service name).

## Making a change
1. Change the code in this repository (a branch + pull request is best).
2. Merge into `main`.
3. Within ~5 minutes both sites are updated: yashinfotech-crm directly, snbp-crm through the sync.
4. Check the sync ran: **Actions → Sync to SNBP deployment** should be green.

## Settings that are per college, not in code
Each college's admin sets these in its own dashboard (Security tab, region rules). New colleges start with:
- counsellors can call / WhatsApp their own students: **on** (logged, admin can switch off)
- callers can call students assigned to them: **on**
