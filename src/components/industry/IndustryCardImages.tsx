"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { CardImageUrls } from "@/types/card";
import styles from "./IndustryCardImages.module.css";

interface IndustryCardImagesProps {
  images: CardImageUrls;
  name: string;
  /** Tap on a photo: open it full screen (0 = front, 1 = back) */
  onOpen: (index: number) => void;
}

/** Card photo(s) in the popup: swipe or tap Front / Back */
export default function IndustryCardImages({ images, name, onOpen }: IndustryCardImagesProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const sides = [
    { label: "Front", src: images.front },
    { label: "Back", src: images.back },
  ].filter((side): side is { label: string; src: string } => Boolean(side.src));

  function goTo(index: number) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollTo({ left: index * track.clientWidth, behavior: "smooth" });
  }

  function handleScroll() {
    const track = trackRef.current;
    if (!track) return;
    setActive(Math.round(track.scrollLeft / track.clientWidth));
  }

  return (
    <div className={styles.images}>
      <div ref={trackRef} className={styles.track} onScroll={handleScroll}>
        {sides.map((side, index) => (
          <button
            key={side.label}
            type="button"
            className={styles.slide}
            onClick={() => onOpen(index)}
            aria-label={`View ${side.label.toLowerCase()} of ${name}'s card full screen`}
          >
            <Image
              src={side.src}
              alt={`${side.label} of ${name}'s business card`}
              fill
              sizes="(min-width: 640px) 480px, 100vw"
              className={styles.image}
              unoptimized /* private photo: no copy in the Next.js image cache */
              loading={index === 0 ? "eager" : "lazy"}
            />
            <span className={styles.zoomHint} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5M11 8v6M8 11h6" />
              </svg>
              Tap to zoom
            </span>
          </button>
        ))}
      </div>

      {sides.length > 1 && (
        <div className={styles.switch} role="tablist" aria-label="Card side">
          {sides.map((side, index) => (
            <button
              key={side.label}
              type="button"
              role="tab"
              aria-selected={active === index}
              className={`${styles.switchButton} ${active === index ? styles.switchOn : ""}`}
              onClick={() => goTo(index)}
            >
              {side.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
