"use client";

import { useRef } from "react";
import styles from "./DemoVideo.module.css";

const youtube = "https://youtu.be/LE142QBCYkI";

export function DemoVideo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  function open() {
    const player = video.current;
    if (!player || !dialog.current) return;
    dialog.current.showModal();
    // Keep playback inside the click gesture on iOS. A browser that blocks
    // playback still offers native controls and the YouTube link.
    player.play().catch(() => {});
  }

  function stop() {
    const player = video.current;
    if (!player) return;
    player.pause();
    player.currentTime = 0;
  }

  return (
    <>
      <button type="button" className={styles.watch} aria-haspopup="dialog" onClick={open}>
        <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#ff754e" />
          <path d="M9.5 6.8v10.4L18 12z" fill="var(--ink)" />
        </svg>
        Watch demo <span>0:40</span>
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Rally demo — Dinner for five"
        onClose={stop}
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className={styles.bar}>
          <strong>Dinner for five</strong>
          <button type="button" aria-label="Close video" onClick={() => dialog.current?.close()}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="m5 5 10 10M15 5 5 15"/>
            </svg>
          </button>
        </div>
        <video
          ref={video}
          className={styles.video}
          aria-label="Rally turns two chats into a dinner plan for five"
          controls playsInline preload="none"
          src="/rally-in-sync.mp4" poster="/rally-in-sync.jpg"
        />
        <div className={styles.meta}>
          <span>Real chat replay · Music only</span>
          <a href={youtube}>Watch on YouTube ↗</a>
        </div>
      </dialog>
      <noscript><a href={youtube}>Watch the 40-second demo on YouTube</a></noscript>
    </>
  );
}
