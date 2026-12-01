export const sampleDescription =
  "Sample RunWrapped finish-line photo. A golden runner trails a glowing route. 47 Sunday runs. Your longest commitment was to the long run.";

export function makeSamplePrint(frame: HTMLCanvasElement | HTMLImageElement) {
  const print = document.createElement("canvas");
  print.width = 900;
  print.height = 1040;
  const ctx = print.getContext("2d");
  if (!ctx) throw new Error("Photo rendering is unavailable");

  const ink = "#241e1b";
  ctx.fillStyle = "#fff3da";
  ctx.fillRect(0, 0, print.width, print.height);
  ctx.fillStyle = ink;
  ctx.font = "bold 25px Arial, sans-serif";
  ctx.fillText("RUNWRAPPED", 38, 51);
  ctx.textAlign = "right";
  ctx.font = "22px monospace";
  ctx.fillText("SAMPLE WRAP", 862, 51);
  ctx.textAlign = "left";

  // The wide scene puts the runner on the right. The phone scene puts them lower.
  const width = frame instanceof HTMLImageElement ? frame.naturalWidth : frame.width;
  const height = frame instanceof HTMLImageElement ? frame.naturalHeight : frame.height;
  const portrait = width / height < 0.85;
  const cropHeight = Math.min(height * 0.92, width * 670 / 836);
  const cropWidth = cropHeight * 836 / 670;
  const x = Math.min(width - cropWidth, Math.max(0, width * (portrait ? 0.5 : 0.64) - cropWidth / 2));
  const y = Math.min(height - cropHeight, Math.max(0, height * (portrait ? 0.64 : 0.5) - cropHeight / 2));
  ctx.drawImage(frame, x, y, cropWidth, cropHeight, 32, 74, 836, 670);

  ctx.fillStyle = ink;
  ctx.font = "bold 118px Georgia, serif";
  ctx.fillText("47", 34, 887);
  const numberEnd = 34 + ctx.measureText("47").width;
  ctx.font = "bold 64px Arial, sans-serif";
  ctx.fillText("SUNDAY RUNS.", numberEnd + 19, 885);
  ctx.fillStyle = "#bb471e";
  ctx.fillRect(38, 921, 824, 3);
  ctx.fillStyle = ink;
  ctx.font = "italic 35px Georgia, serif";
  ctx.fillText("Your longest commitment was to the long run.", 38, 983, 824);

  return print.toDataURL("image/png");
}
