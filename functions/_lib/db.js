// Helpers de banco compartilhados (binding D1: DB).
import { ApiError } from "./respond.js";

export function nowSec() {
  return Math.floor(Date.now() / 1000);
}

export function uuid() {
  return crypto.randomUUID();
}

export async function getUserById(db, id) {
  if (!id) return null;
  return db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
}

export async function getUserByNick(db, nick) {
  if (!nick) return null;
  return db.prepare("SELECT * FROM users WHERE lower(nick) = lower(?)").bind(String(nick)).first();
}

export async function getUserByEmail(db, email) {
  if (!email) return null;
  return db.prepare("SELECT * FROM users WHERE email IS NOT NULL AND lower(email) = lower(?)")
    .bind(String(email)).first();
}

export async function getUserByIdentifier(db, identifier) {
  const value = String(identifier || "").trim();
  if (!value) return null;
  if (value.includes("@")) return getUserByEmail(db, value.toLowerCase());
  return getUserByNick(db, value);
}

export function requireDb(env) {
  if (!env || !env.DB) {
    throw new ApiError("Banco de dados não configurado. A comunidade ainda está sendo ligada.", 503);
  }
  return env.DB;
}

export function effectiveStatus(user, now = nowSec()) {
  if (!user) return null;
  if (user.status === "muted" && user.muted_until != null && Number(user.muted_until) <= now) {
    return "active"; // mute expirado; a linha é corrigida ao carregar a sessão
  }
  return user.status || "active";
}

export function isMuted(user, now = nowSec()) {
  return effectiveStatus(user, now) === "muted";
}
