// Envio de email isolado (hoje: Resend). Para trocar de provedor, mexa
// só neste arquivo. Chave e remetente só vêm de variáveis de ambiente.
import { escapeHtml } from "./validate.js";

export function isLocalOrigin(origin) {
  try {
    const host = new URL(origin).hostname;
    return ["localhost", "127.0.0.1", "::1"].includes(host);
  } catch {
    return false;
  }
}

export function appOrigin(request, env) {
  const configured = String(env?.APP_ORIGIN || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  try {
    return new URL(request?.url || "").origin;
  } catch {
    return "";
  }
}

// Envia o link de recuperação. Nunca inclui a senha no email.
// Sem Resend configurado: em ambiente local, loga o link no console do dev;
// em produção, apenas registra um erro genérico (sem token/link).
export async function sendPasswordResetEmail(env, { to, name, resetUrl }) {
  // Test-only capture. The flag exists only in scripts/test-local.mjs and is
  // also restricted to a local origin, so production never logs reset tokens.
  if (String(env?.SOCIETY_TEST_MODE || '') === '1' && isLocalOrigin(appOrigin(null, env))) {
    console.log(`[test-local] reset URL: ${resetUrl}`);
    return { sent: false, devLogged: true };
  }
  const apiKey = String(env?.RESEND_API_KEY || "").trim();
  const from = String(env?.EMAIL_FROM || "").trim();

  const greetingName = String(name || "").trim();
  const subject = "Redefinir sua senha · Society MLBB";
  const text = [
    greetingName ? `Olá, ${greetingName}!` : "Olá!",
    "",
    "Recebemos um pedido para redefinir a senha da sua conta no Society MLBB.",
    "Use o link abaixo (válido por 1 hora e de uso único):",
    "",
    resetUrl,
    "",
    "Se você não pediu essa alteração, ignore este email: sua senha continua a mesma.",
    "Nunca enviamos sua senha por email.",
    "",
    "— Society MLBB (projeto de fã, sem afiliação com a Moonton)",
  ].join("\n");

  const safeName = escapeHtml(greetingName || "jogador(a)");
  const safeUrl = escapeHtml(resetUrl);
  const html = `<!doctype html><html lang="pt-BR"><body style="font-family:system-ui,sans-serif;background:#07080a;color:#ece9e2;padding:24px">
<p>Olá, ${safeName}!</p>
<p>Recebemos um pedido para redefinir a senha da sua conta no Society MLBB.</p>
<p><a href="${safeUrl}" style="color:#d9b85c">Redefinir minha senha</a> (válido por 1 hora e de uso único)</p>
<p>Se o botão não funcionar, copie este link: ${safeUrl}</p>
<p>Se você não pediu essa alteração, ignore este email: sua senha continua a mesma.</p>
<p style="color:#8a8d94;font-size:.85em">— Society MLBB (projeto de fã, sem afiliação com a Moonton)</p>
</body></html>`;

  if (!apiKey || !from) {
    if (isLocalOrigin(appOrigin(null, env)) || String(env?.APP_ORIGIN || "").includes("localhost")) {
      console.log(`[dev] email de recuperação para ${to} — link: ${resetUrl}`);
      return { sent: false, devLogged: true };
    }
    console.error("[email] RESEND_API_KEY/EMAIL_FROM não configurados; email não enviado.");
    return { sent: false, devLogged: false };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
    });
    if (!res.ok) {
      console.error(`[email] Resend recusou o envio (HTTP ${res.status}).`);
      return { sent: false, devLogged: false };
    }
    return { sent: true, devLogged: false };
  } catch {
    console.error("[email] Falha de rede ao enviar pelo Resend.");
    return { sent: false, devLogged: false };
  }
}
