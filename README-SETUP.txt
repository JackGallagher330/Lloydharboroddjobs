LLOYD HARBOR ODD JOBS — GITHUB PAGES SETUP

FILES
- index.html: homepage and booking form
- portfolio.html: View My Work page with two before/after fireplace projects
- styles.css: shared design
- app.js: booking, shared availability, Formspree email notifications, cancellation
- supabase-schema.sql: shared booking database and secure booking/cancel functions
- assets/: the four fireplace photos used by the portfolio

PART 1 — PUT THE WEBSITE FILES ON GITHUB
1. Open your Lloydharboroddjobs repository on GitHub.
2. On the Code page, choose Add file -> Upload files.
3. Upload index.html, portfolio.html, styles.css, and app.js.
4. Upload the assets folder with all four images inside it. If GitHub's mobile upload screen makes folders difficult, open assets on your device and upload the four image files after creating the assets folder in GitHub.
5. Commit the changes to the main branch.
6. Your existing GitHub Pages site should update after the commit. If it does not, check Settings -> Pages and make sure it is publishing from main / root.

PART 2 — TURN ON SHARED BOOKING AVAILABILITY
The old website saved bookings only in each visitor's browser. That cannot stop two different visitors from choosing the same slot. This version uses Supabase as a shared database.
1. Create a Supabase project at https://supabase.com/.
2. Open SQL Editor -> New query.
3. Open supabase-schema.sql from this project, copy all its contents, paste into Supabase, and Run.
4. In Supabase Project Settings -> API, copy the Project URL and anon/publishable key.
5. In GitHub, open app.js and tap the pencil/Edit button.
6. Replace YOUR_SUPABASE_PROJECT_URL and YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY with the values from Supabase. Do not use the service_role key.
7. Commit the app.js change.

BOOKING BEHAVIOR
- A successful booking is stored centrally in Supabase.
- The booked date/time disappears from availability for all visitors and the page refreshes availability every 12 seconds.
- The database prevents two people from booking the same date/time at nearly the same moment.
- Canceling with the reservation's cancel button changes its status to cancelled, so the slot becomes available again on refresh.
- The customer's own cancellation details are saved in that browser. Clearing browser data or switching devices removes the local cancellation control; the reservation itself remains active. Cross-device self-service cancellation would need a separate email-based cancellation link or customer account.
- The original Formspree endpoint is retained for booking and cancellation email notifications.
- Flexible is currently a separate slot and does not automatically block 4:30, 5:00, or 5:30 PM.

SECURITY
Never put the Supabase service_role key in app.js. Only the public anon/publishable key belongs in browser code.
