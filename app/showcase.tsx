"use client";

import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef, useState } from "react";

const formats = [
  { name: "Feed", size: "1080 × 1080", className: "square", from: -55, angle: -14 },
  { name: "Portrait", size: "1080 × 1350", className: "portrait", from: 0, angle: 0 },
  { name: "Story", size: "1080 × 1920", className: "story", from: 55, angle: 14 },
];

type Format = (typeof formats)[number];

function ExportCard({ format, progress, reduced }: {
  format: Format;
  progress: ReturnType<typeof useScroll>["scrollYProgress"];
  reduced: boolean | null;
}) {
  const x = useTransform(progress, [0, 0.65, 1], [format.from, 0, 0]);
  const rotateY = useTransform(progress, [0, 0.65, 1], [format.angle, 0, 0]);
  const y = useTransform(progress, [0, 0.65, 1], [24, 0, 0]);
  return (
    <motion.figure className={`show-card show-card-${format.className}`} style={reduced ? undefined : {x, y, rotateY}}>
      <div className="show-image" role="img" aria-label={`Runner in the ${format.name.toLowerCase()} crop`} />
      <figcaption><strong>{format.name}</strong><span>{format.size}</span></figcaption>
    </motion.figure>
  );
}

export function FormatShowcase() {
  const stage = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: stage, offset: ["start end", "end center"] });
  return (
    <div className="show-stage" ref={stage}>
      <div className="show-stage-bar"><span>Campaign export</span><span>3 JPG files</span></div>
      <div className="show-frames">
        {formats.map(format => <ExportCard key={format.name} format={format} progress={scrollYProgress} reduced={reduced} />)}
      </div>
    </div>
  );
}

const examples = [
  { button: "First payment", paid: 20, status: "Export access active", detail: "Your first $20 is confirmed. You can export from the studio." },
  { button: "Payment missed", paid: 20, status: "Export access paused", detail: "The payment failed. Your previous $20 still counts toward ownership." },
  { button: "Payment recovered", paid: 40, status: "Export access restored", detail: "The retry cleared. You have one $20 installment remaining." },
  { button: "Final payment", paid: 60, status: "Permanent licence", detail: "All $60 is paid. No further installments are scheduled." },
];

export function OwnershipPreview() {
  const [step, setStep] = useState(0);
  const example = examples[step];
  return (
    <div className="ownership-demo">
      <div className="ownership-controls" aria-label="Illustrative payment events">
        {examples.map((item, index) => (
          <button key={item.button} type="button" aria-pressed={step === index} onClick={() => setStep(index)}>{item.button}</button>
        ))}
      </div>
      <div className="ownership-result" aria-live="polite">
        <div className="ownership-amount"><strong>${example.paid}</strong><span> / $60 paid</span></div>
        <progress max={60} value={example.paid} aria-label="Example ownership progress" />
        <h3>{example.status}</h3><p>{example.detail}</p>
      </div>
    </div>
  );
}
