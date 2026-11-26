"use client";

import type { ReactNode } from "react";
import { PackagingIcon } from "@/components/packaging-icon";
import { APPOINTMENT_STATUS_LABEL, formatTime, formatWeekdayDate } from "@/lib/agenda/agenda-view";
import { phoneHref, type FixedUnitInfo } from "@/lib/agenda/fixed-unit";
import type { Tables } from "@/lib/database.types";
import type { LocalAppointment } from "@/lib/offline/db";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const primaryButton =
  "min-h-12 w-full rounded-lg bg-green-800 px-4 text-base font-semibold text-white hover:bg-green-900 " +
  "focus:outline-none focus:ring-4 focus:ring-green-800/40 disabled:opacity-60";

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-base text-neutral-900">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-green-900">
        {icon}
      </svg>
      <span>{children}</span>
    </p>
  );
}

const ICON_PIN = <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" {...stroke} />;
const ICON_CLOCK = <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" {...stroke} />;
const ICON_CALENDAR = <path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4" {...stroke} />;
const ICON_PHONE = <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" {...stroke} />;
const ICON_MAIL = <path d="M3 6h18v12H3zM3 7l9 6 9-6" {...stroke} />;

const contactButton =
  "flex min-h-12 items-center gap-2 rounded-lg border-2 border-green-800 px-4 text-base font-semibold text-green-950 " +
  "hover:bg-green-50 focus:outline-none focus:ring-4 focus:ring-green-800/30";

export function FixedUnitCard({ info, onSchedule }: { info: FixedUnitInfo; onSchedule: () => void }) {
  const phone = phoneHref(info.phone);
  return (
    <section
      aria-labelledby="unidade-fixa-titulo"
      className="flex flex-col gap-3 rounded-xl border-2 border-green-800 bg-white p-4"
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Recebimento permanente</p>
        <h2 id="unidade-fixa-titulo" className="text-xl font-bold text-neutral-950">
          {info.name}
        </h2>
        <p className="text-sm text-neutral-800">{info.organization}</p>
      </div>
      {info.openingHours && (
        <Row icon={ICON_CLOCK}>
          <strong>{info.openingHours}</strong>
        </Row>
      )}
      {info.address ? (
        <Row icon={ICON_PIN}>
          {info.address}
          {info.municipality ? ` — ${info.municipality}` : ""}
        </Row>
      ) : (
        <p className="rounded-lg border-l-4 border-amber-600 bg-amber-50 p-3 text-base text-neutral-950">
          {info.openingHours
            ? "Endereço: confirme com a ARISBA pelo telefone antes de ir."
            : "Endereço e horário: confirme com a ARISBA pelo telefone antes de ir."}
        </p>
      )}
      {(phone || info.email) && (
        <div className="grid grid-cols-1 gap-2">
          {phone && info.phone && (
            <a href={phone} className={contactButton}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0">
                {ICON_PHONE}
              </svg>
              Ligar: {info.phone}
            </a>
          )}
          {info.email && (
            <a href={`mailto:${info.email}`} className={contactButton}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 shrink-0">
                {ICON_MAIL}
              </svg>
              <span className="break-all">{info.email}</span>
            </a>
          )}
        </div>
      )}
      <button type="button" onClick={onSchedule} className={primaryButton}>
        Agendar entrega na Unidade Fixa
      </button>
    </section>
  );
}

export function ReceivingEventCard({
  event,
  alreadyScheduled,
  onSchedule,
}: {
  event: Tables<"receiving_events">;
  alreadyScheduled: boolean;
  onSchedule: () => void;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-xl border-2 border-neutral-300 bg-white p-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold uppercase tracking-wide text-green-800">{event.municipality}</p>
        <h3 className="text-lg font-bold leading-snug text-neutral-950">{event.location_name}</h3>
      </div>
      <Row icon={ICON_CALENDAR}>
        <strong>{formatWeekdayDate(event.event_date)}</strong>
      </Row>
      <Row icon={ICON_CLOCK}>
        {formatTime(event.start_time)} às {formatTime(event.end_time)}
      </Row>
      <Row icon={ICON_PIN}>{event.address}</Row>
      {event.notes && <p className="text-base text-neutral-800">{event.notes}</p>}
      {alreadyScheduled ? (
        <p className="rounded-lg bg-green-50 p-3 text-base font-semibold text-green-950">
          Você já tem entrega agendada neste recebimento.
        </p>
      ) : (
        <button type="button" onClick={onSchedule} className={primaryButton}>
          Agendar entrega
        </button>
      )}
    </article>
  );
}

const STATUS_STYLE: Record<LocalAppointment["status"], string> = {
  scheduled: "bg-green-800 text-white",
  checked_in: "border-2 border-green-800 text-green-900",
  cancelled: "bg-neutral-200 text-neutral-800",
};

export function AppointmentCard({
  appointment,
  today,
  fixedUnitName,
  onCancel,
}: {
  appointment: LocalAppointment;
  today: string;
  fixedUnitName: string;
  onCancel: (appointment: LocalAppointment) => void;
}) {
  const isEvent = appointment.destination_type === "receiving_event";
  const title = isEvent ? (appointment.event?.location_name ?? "Recebimento indisponível") : fixedUnitName;
  const canCancel = appointment.status === "scheduled" && appointment.scheduled_date >= today;
  const missed = appointment.status === "scheduled" && appointment.scheduled_date < today;
  const total = appointment.vol_lavaveis + appointment.vol_nao_lavaveis + appointment.vol_tampas_secundarias;

  return (
    <article className="flex flex-col gap-3 rounded-xl border-2 border-neutral-300 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          {isEvent && appointment.event && (
            <p className="text-sm font-semibold uppercase tracking-wide text-green-800">
              {appointment.event.municipality}
            </p>
          )}
          <h3 className="text-lg font-bold leading-snug text-neutral-950">{title}</h3>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${STATUS_STYLE[appointment.status]}`}>
          {missed ? "Data passou" : APPOINTMENT_STATUS_LABEL[appointment.status]}
        </span>
      </div>

      <Row icon={ICON_CALENDAR}>
        <strong>{formatWeekdayDate(appointment.scheduled_date)}</strong>
        {isEvent && appointment.event
          ? ` · ${formatTime(appointment.event.start_time)} às ${formatTime(appointment.event.end_time)}`
          : ""}
      </Row>
      {isEvent && appointment.event && <Row icon={ICON_PIN}>{appointment.event.address}</Row>}

      <dl className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            ["lavaveis", "Laváveis", appointment.vol_lavaveis],
            ["nao_lavaveis", "Não laváveis", appointment.vol_nao_lavaveis],
            ["tampas_secundarias", "Tampas/caixas", appointment.vol_tampas_secundarias],
          ] as const
        ).map(([category, label, value]) => (
          <div key={category} className="rounded-lg bg-neutral-100 p-2">
            <dt className="flex flex-col items-center text-xs font-semibold text-neutral-800">
              <PackagingIcon category={category} className="h-8 w-8" />
              {label}
            </dt>
            <dd className="text-xl font-extrabold text-neutral-950">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-neutral-800">Total: {total} embalagens</p>
      {appointment.notes && <p className="text-base text-neutral-800">Obs.: {appointment.notes}</p>}

      {canCancel && (
        <button
          type="button"
          onClick={() => onCancel(appointment)}
          className="min-h-12 w-full rounded-lg border-2 border-red-800 px-4 text-base font-semibold text-red-900 hover:bg-red-50 focus:outline-none focus:ring-4 focus:ring-red-800/30"
        >
          Cancelar agendamento
        </button>
      )}
    </article>
  );
}
