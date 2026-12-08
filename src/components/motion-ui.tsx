"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { MotionConfig, animate, motion, useReducedMotion, type Variants } from "motion/react";

/**
 * Animações de interface (biblioteca `motion`, D-10): entrada
 * suave das listas e cartões, título que sobe letra a letra, números que
 * contam e cartões que sobem ao passar o dedo/mouse.
 *
 * Quem pede "reduzir movimento" no celular vê só o esmaecer, sem deslocamento
 * (`MotionConfig reducedMotion="user"` em `MotionProvider`).
 */

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_RISE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

const groupVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
};

/** Cada cartão entra subindo e aparecendo, um depois do outro. */
export const revealItemVariants: Variants = {
  hidden: { opacity: 0, y: 24, scale: 0.985 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: EASE_OUT } },
};

type ListProps = Omit<ComponentProps<typeof motion.ul>, "variants" | "initial" | "animate">;
type ItemProps = Omit<ComponentProps<typeof motion.li>, "variants">;
type GroupProps = Omit<ComponentProps<typeof motion.div>, "variants" | "initial" | "animate">;
type BlockProps = Omit<ComponentProps<typeof motion.div>, "variants">;

/** `<ul>` cujos itens (`RevealItem`) entram em sequência. */
export function RevealList(props: ListProps) {
  return <motion.ul variants={groupVariants} initial="hidden" animate="show" {...props} />;
}

export function RevealItem(props: ItemProps) {
  return <motion.li variants={revealItemVariants} {...props} />;
}

/** Bloco cujos filhos (`RevealBlock`, `LiftLink`) entram em sequência. */
export function RevealGroup(props: GroupProps) {
  return <motion.div variants={groupVariants} initial="hidden" animate="show" {...props} />;
}

export function RevealBlock(props: BlockProps) {
  return <motion.div variants={revealItemVariants} {...props} />;
}

const MotionLinkBase = motion.create(Link);

/** Atalho (cartão-link) que entra em sequência e sobe um pouco ao passar o mouse/tocar. */
export function LiftLink(props: Omit<ComponentProps<typeof MotionLinkBase>, "variants">) {
  return (
    <MotionLinkBase
      variants={revealItemVariants}
      whileHover={{ y: -3, transition: { duration: 0.35, ease: EASE_OUT } }}
      whileTap={{ scale: 0.98 }}
      {...props}
    />
  );
}

/** Título que sobe letra a letra (leitor de tela lê o texto inteiro). */
export function RiseTitle({ text, className = "" }: { text: string; className?: string }) {
  let index = 0;
  return (
    <h1 aria-label={text} className={className}>
      {text.split(" ").map((word, wordIndex) => (
        <span key={wordIndex}>
          {wordIndex > 0 ? " " : null}
          <span aria-hidden="true" className="-mb-[0.08em] inline-block overflow-hidden pb-[0.08em] align-top">
            {[...word].map((char, charIndex) => {
              const delay = 0.05 + index++ * 0.024;
              return (
                <motion.span
                  key={charIndex}
                  className="inline-block"
                  initial={{ y: "115%" }}
                  animate={{ y: "0%" }}
                  transition={{ duration: 0.85, ease: EASE_RISE, delay }}
                >
                  {char}
                </motion.span>
              );
            })}
          </span>
        </span>
      ))}
    </h1>
  );
}

/** Número que conta de 0 até o valor (e anima quando o valor muda). */
export function CountUp({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    if (reduce) {
      current.current = value;
      return;
    }
    const controls = animate(current.current, value, {
      duration: 1.1,
      ease: EASE_OUT,
      onUpdate: (latest) => {
        current.current = latest;
        setShown(latest);
      },
    });
    return () => controls.stop();
  }, [value, reduce]);

  // O leitor de tela recebe o valor certo de uma vez (a contagem fica só na tela,
  // para não anunciar "1, 2, 3…" numa região aria-live). Com "reduzir movimento",
  // a tela também mostra o valor direto.
  return (
    <>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{reduce ? value : Math.round(shown)}</span>
    </>
  );
}
