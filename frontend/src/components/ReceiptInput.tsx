import React, { useState } from "react";
import { Camera, Image } from "lucide-react";
import { IS_APP } from "../platform/app";
import { readImage, takePicture, type PhotoSource } from "../platform/phone";
import { errorText } from "../utils/useLoad";

// Photo of the receipt: a file in the web; camera or gallery in the app
export const ReceiptInput: React.FC<{ id: string; className?: string; onPhoto: (photo: string) => void }> = ({ id, className, onPhoto }) => {
  const [problem, setProblem] = useState("");
  const run = async (read: () => Promise<string | null>) => {
    setProblem("");
    try {
      const photo = await read();
      if (photo) onPhoto(photo);
    } catch (err) {
      setProblem(errorText(err));
    }
  };
  const button = (source: PhotoSource, label: string, icon: React.ReactNode) => (
    <button type="button" className="photo-btn" onClick={() => run(() => takePicture(source))}>{icon} {label}</button>
  );
  return (
    <>
      {IS_APP ? (
        <div className="photo-btns" id={id} role="group" aria-label="Foto del comprobante">
          {button("camera", "Tomar foto", <Camera size={20} aria-hidden="true" />)}
          {button("gallery", "Elegir foto", <Image size={20} aria-hidden="true" />)}
        </div>
      ) : (
        <input
          id={id}
          type="file"
          accept="image/*"
          className={className}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void run(() => readImage(file));
          }}
        />
      )}
      {problem && <p className="photo-problem" role="alert">{problem}</p>}
    </>
  );
};
