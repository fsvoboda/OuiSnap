"use client";

import { ArrowLeft, CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { inputClass, type AdminEvent, type MailLogEntry, type MailQueueEntry } from "./types";

// Types de messages, en clair. Une valeur inconnue s'affiche telle quelle.
const KIND_LABELS: Record<string, string> = {
  welcome: "Bienvenue (invité)",
  open_organizer: "Ouverture (organisateurs)",
  reveal_organizer: "Révélation (organisateurs)",
  reveal_guest: "Révélation (invité)",
  delete_organizer: "Suppression à venir (organisateurs)",
  delete_admin: "Suppression à venir (administrateur)",
  contact: "Formulaire de contact",
  admin_reset: "Mot de passe oublié",
};

const kindLabel = (kind: string) => KIND_LABELS[kind] ?? kind;

// Les dates sont toujours montrées à l'heure de Paris, où que soit l'administrateur.
function parisDate(iso: string | null) {
  if (!iso) return "date inconnue";
  return new Date(iso).toLocaleString("fr-FR", {
    timeZone: "Europe/Paris",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Journal des e-mails envoyés par le site, plus ceux qui attendent un nouvel essai ou ont été abandonnés.
export function MailLog({
  events,
  onBack,
  onExpired,
}: {
  events: AdminEvent[];
  onBack: () => void;
  onExpired: () => void; // session perdue : l'application revient à l'écran de connexion
}) {
  const [eventId, setEventId] = useState(""); // vide = tous les événements
  const [data, setData] = useState<{ mails: MailLogEntry[]; queue: MailQueueEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ mails: MailLogEntry[]; queue: MailQueueEntry[] }>("admin-mails", eventId ? { eventId } : {})
      .then((result) => {
        if (cancelled) return;
        setData({ mails: result.mails, queue: result.queue });
        setError(null);
      })
      .catch((reason: ApiError) => {
        if (cancelled) return;
        if (reason.status === 401) onExpired();
        else setError(reason.message);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, onExpired]);

  const pending = data?.queue.filter((item) => !item.abandonedAt) ?? [];
  const abandoned = data?.queue.filter((item) => item.abandonedAt) ?? [];

  return (
    <main className="flex flex-col gap-6">
      <div className="flex items-start gap-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Retour à la liste des événements"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-creme/30 active:scale-95"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h2 className="font-serif text-4xl leading-[1.1]">E-mails envoyés</h2>
          <p className="mt-1 text-sm text-brume">
            Le journal commence le 28 novembre 2026. Il est effacé avec l&apos;album ; les autres
            messages sont gardés six mois.
          </p>
        </div>
      </div>

      <label className="flex flex-col gap-2 text-sm text-brume">
        Événement
        <select value={eventId} onChange={(change) => setEventId(change.target.value)} className={inputClass}>
          <option value="">Tous les événements</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.title}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p role="alert" className="text-sm text-[#f0a39e]">
          {error}
        </p>
      )}
      {!data && !error && <p className="text-brume">Chargement des e-mails…</p>}

      {pending.length > 0 && (
        <QueueBlock title="En attente" tone="text-or-clair" items={pending} />
      )}
      {abandoned.length > 0 && (
        <QueueBlock title="Abandonnés" tone="text-[#f0a39e]" items={abandoned} />
      )}

      {data && data.mails.length === 0 && <p className="text-brume">Aucun e-mail envoyé pour l&apos;instant.</p>}

      {data && data.mails.length > 0 && (
        <ul className="flex flex-col gap-3">
          {data.mails.map((mail) => (
            <li key={mail.id} className="flex flex-col gap-1 rounded-2xl border border-creme/15 bg-sapin-800/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <p className="text-sm text-brume">{parisDate(mail.at)}</p>
                {mail.ok ? (
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-creme">
                    <CheckCircle size={16} weight="fill" className="text-or-clair" />
                    Envoyé
                  </p>
                ) : (
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[#f0a39e]">
                    <WarningCircle size={16} weight="fill" />
                    Échec
                  </p>
                )}
              </div>
              <p className="libelle text-or-clair">{kindLabel(mail.kind)}</p>
              <p className="break-words text-creme">{mail.subject}</p>
              <p className="break-all text-sm text-brume">À : {mail.recipients}</p>
              <p className="break-words text-sm text-brume">Événement : {mail.eventTitle ?? "—"}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

// Messages de la file qui ne sont pas partis : nouvel essai prévu, ou abandon.
function QueueBlock({ title, tone, items }: { title: string; tone: string; items: MailQueueEntry[] }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-creme/20 p-4">
      <h3 className={`font-semibold ${tone}`}>
        {title} ({items.length})
      </h3>
      <ul className="flex flex-col gap-2 text-sm text-brume">
        {items.map((item, index) => (
          <li key={index} className="break-words">
            {kindLabel(item.kind)} · {item.eventTitle ?? "—"} ·{" "}
            {item.abandonedAt
              ? `abandonné le ${parisDate(item.abandonedAt)} après ${item.attempts} essai${item.attempts > 1 ? "s" : ""}`
              : item.attempts === 0
                ? "premier essai à venir"
                : `${item.attempts} essai${item.attempts > 1 ? "s" : ""}, nouvel essai prévu`}
          </li>
        ))}
      </ul>
    </section>
  );
}
