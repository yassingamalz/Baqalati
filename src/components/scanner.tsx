"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { readBarcode } from "@/lib/barcode-reader";
import { useI18n } from "./i18n-provider";
import { Icon } from "./icon";

const INTERVAL = 120;
/** A barcode must leave the frame this long before it counts again. */
const REPEAT_AFTER = 900;

let audio: AudioContext | undefined;

function beep() {
  navigator.vibrate?.(60);
  if (!audio) return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = 1500;
  gain.gain.value = 0.15;
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.08);
}

export function Scanner({ onScan }: { onScan: (ean: string) => void }) {
  const { t } = useI18n();
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<"denied" | "missing" | null>(null);
  const [flash, setFlash] = useState(0);
  const video = useRef<HTMLVideoElement>(null);

  const report = useEffectEvent((ean: string) => {
    beep();
    setFlash((n) => n + 1);
    onScan(ean);
  });

  useEffect(() => {
    if (!on) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let last = { ean: "", seen: 0 };

    async function look() {
      const element = video.current;
      if (stopped || !element) return;
      try {
        if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          const ean = await readBarcode(element);
          const now = performance.now();
          if (ean && !stopped) {
            const repeated =
              ean === last.ean && now - last.seen < REPEAT_AFTER;
            last = { ean, seen: now };
            if (!repeated) report(ean);
          }
        }
      } catch {
        // One unreadable frame, or the reader still downloading: try the next.
      }
      if (!stopped) timer = setTimeout(look, INTERVAL);
    }

    async function start() {
      try {
        if (!navigator.mediaDevices) throw new Error("No camera access");
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "environment",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (stopped) return stream.getTracks().forEach((track) => track.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        look();
      } catch (error) {
        if (stopped) return;
        setProblem(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "denied"
            : "missing",
        );
        setOn(false);
      }
    }

    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [on]);

  if (!on) {
    return (
      <div>
        <button
          type="button"
          className="flex h-24 w-full items-center justify-center gap-3 rounded-xl bg-ink text-lg font-medium text-white active:bg-ink/85"
          onClick={() => {
            // Browsers allow sound only if it is prepared inside a tap.
            audio ??= new AudioContext();
            audio.resume();
            setProblem(null);
            setOn(true);
          }}
        >
          <Icon name="scan" className="size-7" />
          {t.startCamera}
        </button>
        {problem && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {problem === "denied" ? t.cameraDenied : t.cameraMissing}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="relative h-44 overflow-hidden rounded-xl bg-ink sm:h-56">
      <video ref={video} muted playsInline className="size-full object-cover" />
      <div
        key={flash}
        className={`pointer-events-none absolute inset-x-8 inset-y-7 rounded-lg border-2 border-white/80 ${flash ? "animate-scanned" : ""}`}
      />
      <button
        type="button"
        aria-label={t.stopCamera}
        className="absolute end-2 top-2 grid size-11 place-items-center rounded-full bg-ink/70 text-white"
        onClick={() => setOn(false)}
      >
        <Icon name="close" className="size-5" />
      </button>
    </div>
  );
}
