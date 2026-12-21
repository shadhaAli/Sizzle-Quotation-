# Sizzle Quotation System

Admin and accountant website for making quotations. You type the quotation in English,
the system translates it to Arabic, you check the Arabic, and download the official PDF in Arabic.

## 1. First-time setup (once)
1. Install **Node.js LTS** from https://nodejs.org (version 18 or newer).
2. Open this folder in **VS Code** (File → Open Folder → `sizzle-quotations`).
3. Open the terminal (View → Terminal) and run:
   ```
   npm install
   ```
   This also downloads a small Chrome used to make the PDFs (needs internet, takes a minute).
4. Copy your logo into `public/images/` and name it **logo.png**
   (you can take it from the website's `pdf-images` folder).

## 2. Run it (every time)
```
npm start
```
Open **http://localhost:3000** in the browser. Stop it with `Ctrl + C` in the terminal.

## 3. Default logins — change these passwords right away (Users & settings)
| Role       | Username   | Password    |
|------------|------------|-------------|
| Admin      | admin      | admin123    |
| Accountant | accountant | account123  |

## 4. How it works
1. **New quotation** → fill customer, project, items, terms. Choose the number of rows and
   text columns, then press *Apply* (or use + Add row / + Add column). Total updates live.
2. **Save & go to Arabic version** → the system translates every text to Arabic.
   Read and correct each line, then **Download PDF (Arabic)**.
3. On the list: **Approve** / **Cancel**, **Archive** / **Restore**, **Copy**, filters
   (customer, project, amount from/to, status, date).
4. **History** shows every action with date, time and user.

## 5. Who can do what
| Action                                                      | Admin | Accountant |
|-------------------------------------------------------------|:-----:|:----------:|
| Create, edit, translate, download PDF                       |  ✔    |  ✔         |
| Approve / cancel, archive / restore, copy                   |  ✔    |  ✔         |
| Reopen an approved or cancelled quotation                   |  ✔    |            |
| Delete permanently                                          |  ✔    |            |
| Users, numbering, VAT, validity days, default terms          |  ✔    |            |

## 6. Files
- `server.js` – the server (logins, saving, translation, PDF)
- `data/db.json` – **all your data** (created on first run). **Back up this file regularly.**
- `public/js/company.js` – the fixed company content (sidebar, contact, thank-you text) in English and Arabic
- `public/css/quote.css` – the look of the quotation PDF
- `public/*.html` – the pages

## Notes
- Translation uses Google's free translate service and needs internet. If it fails, the page
  tells you and you can type the Arabic yourself.
- Approved and cancelled quotations are locked; the admin can reopen them.
- Port 3000 is used, so it does not clash with the website on port 8000.
