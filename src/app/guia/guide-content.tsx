"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { PACKAGING_ICON_PATHS } from "@/components/packaging-icon";
import { getMeta, setMeta } from "@/lib/offline/db";

/** Chave no `meta` do IndexedDB. Suba o sufixo se os ids dos passos mudarem. */
const CHECKLIST_META_KEY = "guide_checklist_v1";

type Checklist = Record<string, boolean>;

interface Step {
  id: string;
  text: ReactNode;
}

interface Section {
  id: string;
  title: string;
  /** Nome curto na aba. */
  tab: string;
  appliesTo: string;
  icon: ReactNode;
  note?: ReactNode;
  steps: Step[];
}

const Strong = ({ children }: { children: ReactNode }) => <strong className="font-extrabold">{children}</strong>;
const Danger = ({ children }: { children: ReactNode }) => (
  <strong className="font-extrabold text-red-800">{children}</strong>
);

const iconStroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const SECTIONS: Section[] = [
  {
    id: "triplice",
    tab: "Tríplice",
    title: "1. Tríplice lavagem",
    appliesTo: "Embalagens rígidas laváveis (plástico ou metal) de produto que se mistura com água.",
    note: (
      <>
        Faça <Strong>logo após esvaziar</Strong>, antes que o resto do produto seque. Use{" "}
        <Strong>luvas, óculos e avental</Strong>.
      </>
    ),
    icon: PACKAGING_ICON_PATHS.lavaveis,
    steps: [
      { id: "triplice-1", text: <>Esvazie <Strong>totalmente</Strong> a embalagem no tanque do pulverizador.</> },
      { id: "triplice-2", text: <>Encha <Strong>1/4 (um quarto)</Strong> da embalagem com água limpa.</> },
      { id: "triplice-3", text: <>Tampe bem e <Strong>agite por 30 segundos</Strong>.</> },
      { id: "triplice-4", text: <>Despeje a água da lavagem <Strong>no tanque do pulverizador</Strong>.</> },
      { id: "triplice-5", text: <>Repita a lavagem até completar <Strong>3 vezes</Strong>.</> },
      { id: "triplice-6", text: <><Strong>Fure o fundo</Strong> da embalagem para não ser reutilizada, sem estragar o rótulo.</> },
    ],
  },
  {
    id: "pressao",
    tab: "Pressão",
    title: "2. Lavagem sob pressão",
    appliesTo: "Alternativa à tríplice lavagem, para pulverizadores com equipamento de lavagem.",
    icon: (
      <>
        <path d="M18 6h12v6l4 4v14H14V16l4-4z" {...iconStroke} />
        <path d="M14 34h20l-6 8h-8z" {...iconStroke} />
        <path d="M24 42v6M18 50l-2 4M30 50l2 4M24 52v4" {...iconStroke} />
      </>
    ),
    steps: [
      { id: "pressao-1", text: <>Encaixe a embalagem vazia no <Strong>funil</Strong> do pulverizador.</> },
      { id: "pressao-2", text: <>Acione o <Strong>jato de água por 30 segundos</Strong>.</> },
      { id: "pressao-3", text: <>Deixe a água da lavagem ir para o <Strong>tanque do pulverizador</Strong> (calda).</> },
      { id: "pressao-4", text: <><Strong>Fure o fundo</Strong> da embalagem para inutilizar.</> },
    ],
  },
  {
    id: "nao-lavaveis",
    tab: "Não laváveis",
    title: "3. Não laváveis e flexíveis",
    appliesTo: "Sacos plásticos ou de papel, papelão contaminado e embalagens rasgadas ou danificadas.",
    icon: PACKAGING_ICON_PATHS.nao_lavaveis,
    steps: [
      { id: "nao-lavaveis-1", text: <>Esvazie <Strong>totalmente</Strong> a embalagem.</> },
      { id: "nao-lavaveis-2", text: <><Danger>Nunca lave</Danger> estas embalagens.</> },
      { id: "nao-lavaveis-3", text: <>Guarde dentro de <Strong>embalagem de resgate</Strong> (saco plástico apropriado) bem fechada.</> },
    ],
  },
  {
    id: "tampas",
    tab: "Tampas",
    title: "4. Tampas e embalagens secundárias",
    appliesTo: "Tampas, caixas de papelão e embalagens que não tiveram contato com o produto.",
    icon: PACKAGING_ICON_PATHS.tampas_secundarias,
    steps: [
      { id: "tampas-1", text: <>Guarde as <Strong>tampas separadas</Strong> das embalagens, em saco plástico.</> },
      { id: "tampas-2", text: <>Caixas de papelão limpas: <Strong>dobre e amarre</Strong> em fardos, separadas.</> },
      { id: "tampas-3", text: <><Danger>Não misture</Danger> embalagens secundárias com as contaminadas.</> },
    ],
  },
  {
    id: "prazos",
    tab: "Prazos",
    title: "5. Prazos e fiscalização",
    appliesTo: "Lei Federal nº 14.785, de 27 de dezembro de 2023, e órgãos de fiscalização.",
    icon: (
      <>
        <rect x="8" y="12" width="40" height="38" rx="3" {...iconStroke} />
        <path d="M8 22h40M18 6v10M38 6v10" {...iconStroke} />
        <path d="M18 36l6 6 12-12" {...iconStroke} />
      </>
    ),
    steps: [
      {
        id: "prazos-1",
        text: <>Devolva as embalagens em até <Strong>1 ano da data de emissão da nota fiscal</Strong> de compra.</>,
      },
      {
        id: "prazos-2",
        text: <>Até devolver, guarde em <Strong>local coberto e ventilado</Strong>, longe de crianças e animais.</>,
      },
      {
        id: "prazos-3",
        text: <>Guarde o <Strong>comprovante de devolução por no mínimo 1 ano</Strong>, para apresentar aos órgãos de fiscalização quando necessário.</>,
      },
    ],
  },
];

/** Guia de preparo com checklist salvo localmente (IndexedDB); funciona sem internet. */
export function GuideContent() {
  const [checked, setChecked] = useState<Checklist>({});

  useEffect(() => {
    let cancelled = false;
    getMeta<Checklist>(CHECKLIST_META_KEY)
      .then((stored) => {
        if (cancelled || !stored || typeof stored !== "object") return;
        // Marcações feitas antes do carregamento prevalecem.
        setChecked((current) => ({ ...stored, ...current }));
      })
      .catch(() => {
        // IndexedDB indisponível: checklist funciona só na sessão atual.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function persist(next: Checklist) {
    setChecked(next);
    setMeta(CHECKLIST_META_KEY, next).catch(() => {});
  }

  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function selectTab(index: number, focus: boolean) {
    const next = (index + SECTIONS.length) % SECTIONS.length;
    setActiveIndex(next);
    if (focus) tabRefs.current[next]?.focus();
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const moves: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: SECTIONS.length - 1 };
    const target = moves[event.key];
    if (target === undefined) return;
    event.preventDefault();
    selectTab(target, true);
  }

  const total = SECTIONS.reduce((sum, section) => sum + section.steps.length, 0);
  const done = Object.values(checked).filter(Boolean).length;
  const nextSection = SECTIONS[activeIndex + 1];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-base font-semibold text-neutral-900" aria-live="polite">
        {done} de {total} passos marcados
      </p>

      {/* Abas por etapa (padrão WAI-ARIA): setas, Home e End trocam de aba. */}
      <div
        role="tablist"
        aria-label="Etapas do guia"
        className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
      >
        {SECTIONS.map((section, index) => {
          const selected = index === activeIndex;
          const stepsDone = section.steps.filter((step) => checked[step.id] === true).length;
          const complete = stepsDone === section.steps.length;
          return (
            <button
              key={section.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`guia-aba-${section.id}`}
              aria-selected={selected}
              aria-controls={`guia-painel-${section.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(index, false)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className={`flex min-h-12 shrink-0 snap-start flex-col items-center justify-center rounded-2xl border-2 px-3 py-1 leading-tight focus:outline-none focus-visible:ring-4 focus-visible:ring-green-800/40 ${
                selected
                  ? "border-green-800 bg-green-800 text-white"
                  : "border-neutral-300 bg-white text-neutral-950 hover:border-green-800"
              }`}
            >
              <span className="text-base font-bold">{section.tab}</span>
              <span className={`text-sm font-semibold ${selected ? "text-green-50" : complete ? "text-green-800" : "text-neutral-700"}`}>
                {complete ? "✓ " : ""}
                {stepsDone}/{section.steps.length}
              </span>
            </button>
          );
        })}
      </div>

      {SECTIONS.map((section, index) => (
        <section
          key={section.id}
          id={`guia-painel-${section.id}`}
          role="tabpanel"
          aria-labelledby={`guia-aba-${section.id}`}
          hidden={index !== activeIndex}
          className="flex flex-col gap-3 surface-card p-4"
        >
          <div className="flex items-start gap-3">
            <svg viewBox="0 0 56 56" aria-hidden="true" className="h-14 w-14 shrink-0 text-green-900">
              {section.icon}
            </svg>
            <div className="flex flex-col gap-1">
              <h2 id={`${section.id}-title`} className="text-xl font-bold text-neutral-950">
                {section.title}
              </h2>
              <p className="text-base text-neutral-800">{section.appliesTo}</p>
            </div>
          </div>

          {section.note && (
            <p className="rounded-lg border-l-4 border-amber-600 bg-amber-50 p-3 text-base text-neutral-950">
              {section.note}
            </p>
          )}

          <ol className="flex flex-col gap-2">
            {section.steps.map((step) => {
              const isChecked = checked[step.id] === true;
              return (
                <li key={step.id}>
                  <label
                    className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border-2 p-3 text-lg leading-snug ${
                      isChecked ? "border-green-800 bg-green-50 text-neutral-700" : "border-neutral-200 text-neutral-950"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => persist({ ...checked, [step.id]: !isChecked })}
                      className="mt-0.5 h-7 w-7 shrink-0 accent-green-800"
                    />
                    <span>{step.text}</span>
                  </label>
                </li>
              );
            })}
          </ol>

          {nextSection && index === activeIndex && (
            <button
              type="button"
              onClick={() => {
                selectTab(activeIndex + 1, true);
                tabRefs.current[activeIndex + 1]?.scrollIntoView({ block: "nearest", inline: "center" });
              }}
              className="min-h-12 w-full rounded-full bg-green-800 px-4 text-lg font-semibold text-white hover:bg-green-900 focus:outline-none focus:ring-4 focus:ring-green-800/40"
            >
              Próxima etapa: {nextSection.tab} →
            </button>
          )}
        </section>
      ))}

      <button
        type="button"
        onClick={() => persist({})}
        disabled={done === 0}
        className="min-h-12 w-full rounded-full border-2 border-neutral-800 px-4 text-lg font-semibold text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30 disabled:opacity-50"
      >
        Limpar marcações
      </button>
    </div>
  );
}
