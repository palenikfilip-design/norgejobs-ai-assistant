/** Notification text is app-owned. Applicant content stays inside the application. */
export function applicationNotification(origin: string) {
  return {
    subject: "Nová pracovní přihláška v Leslie",
    text: `Dostal(a) jsi novou pracovní přihlášku. Zprávu uchazeče a případný životopis najdeš po přihlášení v přehledu firmy: ${origin}/employer/dashboard`,
    html: `<div style="font-family:sans-serif;max-width:560px"><p>Dostal(a) jsi novou pracovní přihlášku.</p><p>Zprávu uchazeče a případný životopis najdeš po přihlášení v přehledu firmy.</p><p><a href="${origin}/employer/dashboard">Otevřít přihlášky</a></p><p>Leslie</p></div>`,
  };
}