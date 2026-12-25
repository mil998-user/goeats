import React, { useState } from "react";
import { safeImage } from "./storeRules";

// The first picture that opens. Without any, the first letter: never a broken picture
export const StorePhoto: React.FC<{ sources: (string | null | undefined)[]; name: string }> = ({ sources, name }) => {
  const [failed, setFailed] = useState<string[]>([]);
  const src = sources.map(safeImage).find((image) => image && !failed.includes(image));
  return src
    ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed((now) => [...now, src])} />
    : <span aria-hidden="true">{name[0]}</span>;
};
