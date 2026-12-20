"use client";

import { useEffect, useRef, useState } from "react";
import { isDesktopApp } from "@/lib/desktop-app";
import { cdnUrl } from "@/lib/site";

/* Media su CDN (R2). Il poster JPG può mancare: il video è la fonte di verità. */
const PHOTO = cdnUrl("/images/albero-salotto-natale.jpg?v=albero2");
const VIDEO = cdnUrl("/images/albero-salotto-natale.mp4?v=albero2");

/** Salotto natalizio full-bleed: video loop (mp4), fallback foto se il video non parte. */
export function AlberoScene() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoOk, setVideoOk] = useState(true);
  const [photoOk, setPhotoOk] = useState(true);
  /* WebView2: il loop MP4 a schermo intero tiene alto CPU/GPU — solo poster. */
  const [allowVideo, setAllowVideo] = useState(true);

  useEffect(() => {
    setAllowVideo(!isDesktopApp());
  }, []);

  useEffect(() => {
    if (!allowVideo || !videoOk) return;
    const el = videoRef.current;
    if (!el) return;
    const tryPlay = () => {
      void el.play().catch(() => {});
    };
    tryPlay();
    el.addEventListener("loadeddata", tryPlay);
    return () => el.removeEventListener("loadeddata", tryPlay);
  }, [allowVideo, videoOk]);

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden bg-[#07040f]"
      aria-hidden
    >
      {photoOk ? (
        <img
          src={PHOTO}
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-center sm:object-[58%_45%] select-none"
          draggable={false}
          onError={() => setPhotoOk(false)}
        />
      ) : null}
      {allowVideo && videoOk ? (
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover object-center sm:object-[58%_45%] select-none"
          autoPlay
          muted
          loop
          playsInline
          controls={false}
          disablePictureInPicture
          disableRemotePlayback
          preload="auto"
          poster={photoOk ? PHOTO : undefined}
          tabIndex={-1}
          onContextMenu={(e) => e.preventDefault()}
          onError={() => setVideoOk(false)}
        >
          <source src={VIDEO} type="video/mp4" />
        </video>
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-black/15" />
    </div>
  );
}
