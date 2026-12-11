"use client";

import { useEffect, useState } from "react";
import { MAX_PHOTO_BYTES, PHOTO_TYPES } from "@/lib/photos";

/**
 * The file input of the photo form, with a preview of the chosen file
 * before it is saved (Task 033 plan D5). Without JavaScript the form still
 * works; only the preview and the early size check are missing.
 */
export function PhotoPicker() {
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setProblem(null);
    setPreview(null);
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      setProblem("That photo is larger than 5 MB.");
      event.target.value = "";
      return;
    }
    setPreview(URL.createObjectURL(file));
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="photo-file" className="block font-medium">
          Choose a photo
        </label>
        <p id="photo-help" className="text-sm text-slate-700">
          JPEG, PNG or WebP, up to 5 MB. It is cropped to a square, and location
          and camera details are removed.
        </p>
        <input
          id="photo-file"
          name="photo"
          type="file"
          required
          accept={PHOTO_TYPES.join(",")}
          aria-describedby="photo-help"
          onChange={choose}
          className="mt-2 block w-full text-sm file:mr-3 file:rounded-md file:border file:border-slate-400 file:bg-white file:px-3 file:py-2 focus-visible:outline-2 focus-visible:outline-blue-700"
        />
      </div>
      {problem && (
        <p role="alert" className="text-red-800">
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
          <figcaption className="text-sm text-slate-700">
            Preview. Not saved yet.
          </figcaption>
        </figure>
      )}
    </div>
  );
}
