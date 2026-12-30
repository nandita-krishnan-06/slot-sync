"use client";

import { useEffect, useState } from "react";
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from "@/lib/photos";
import { HINT } from "@/components/ui";

/**
 * The file input of the photo form, with a preview of the chosen file
 * before it is saved (Task 033 plan D5). Without JavaScript the form still
 * works; only the preview and the early size check are missing.
 */
export function PhotoPicker() {
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setProblem(null);
    setPreview(null);
    setFileName(file?.name ?? null);
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      setProblem("That photo is larger than 5 MB.");
      event.target.value = "";
      return;
    }
    setPreview(URL.createObjectURL(file));
  }

  return (
    <div className="pf-picker">
      <div className="pf-file">
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
        </svg>
        <label htmlFor="photo-file">
          <strong>{fileName ?? "Choose a photo"}</strong>
        </label>
        <span id="photo-help">
          JPEG, PNG or WebP, up to 5 MB. It is cropped to a square, and location
          and camera details are removed.
        </span>
        <input
          id="photo-file"
          name="photo"
          type="file"
          required
          accept={PHOTO_TYPES.join(",")}
          aria-describedby="photo-help"
          onChange={choose}
        />
      </div>
      {problem && (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      )}
      {preview && (
        <figure className="flex items-center gap-3">
          {/* A local object URL for the chosen file. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="Preview of the chosen photo"
            data-testid="photo-preview"
            width={80}
            height={80}
            className="h-20 w-20 rounded-full object-cover"
          />
          <figcaption className={HINT}>Preview. Not saved yet.</figcaption>
        </figure>
      )}
    </div>
  );
}
