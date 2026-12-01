import { useEffect, useState, type RefObject } from "react";
import { Download, X } from "lucide-react";
import type { HeroScene } from "@/hero/scene";
import { makeSamplePrint, sampleDescription } from "@/hero/samplePrint";

type Props = {
  scene: HeroScene | null;
  poster: RefObject<HTMLImageElement>;
  onClose: () => void;
};

export default function SampleWrap({ scene, poster, onClose }: Props) {
  const [photo, setPhoto] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function exposePhoto() {
      try {
        if (scene) {
          setPhoto(makeSamplePrint(scene.captureFrame()));
          return;
        }
        const image = poster.current;
        if (!image) throw new Error("Missing track poster");
        await image.decode();
        if (active) setPhoto(makeSamplePrint(image));
      } catch {
        if (active) setFailed(true);
      }
    }
    void exposePhoto();
    return () => { active = false; };
  }, [scene, poster]);

  return (
    <div className="mx-auto w-full max-w-[min(23rem,49svh)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-300 md:max-w-[min(26rem,59svh)]">
      {photo ? (
        <img src={photo} width={900} height={1040} alt={sampleDescription}
          className="block w-full rotate-[-2deg] shadow-[0_18px_55px_#0009]" />
      ) : (
        <p role="status" className="grid aspect-[900/1040] place-content-center bg-[#fff3da] p-5 text-center text-stone-900">
          {failed ? "The photo couldn’t load. Close the preview and try again." : "Developing your sample…"}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 text-sm font-medium text-white">
        {photo && <a href={photo} download="RunWrapped-sample.png" className="inline-flex min-h-11 items-center gap-2 hover:underline">
          <Download size={16} aria-hidden /> Save photo
        </a>}
        <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center gap-2 hover:underline">
          <X size={16} aria-hidden /> Close preview
        </button>
      </div>
    </div>
  );
}
