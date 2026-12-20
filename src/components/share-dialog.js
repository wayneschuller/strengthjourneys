// Shared preview and PNG actions for social cards and stories.
import { useState, useEffect, useRef } from "react";
import { Download, Share2, Copy, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { canNativeShareFiles, downloadBlob } from "@/lib/recap-share-image";

export default function ShareDialog({
  title,
  description,
  controls,
  formats,
  onClose,
  wide = false,
  imageKey,
  ...props
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className={
          formats
            ? "h-[min(94dvh,46rem)] w-[94vw] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden rounded-2xl p-4 sm:max-w-2xl sm:p-6"
            : `max-h-[95dvh] w-[94vw] max-w-sm gap-3 overflow-y-auto rounded-2xl p-4 sm:grid-cols-[minmax(0,1fr)_18.5rem] sm:items-center sm:gap-6 sm:p-6 ${wide ? "sm:max-w-5xl" : "sm:max-w-2xl"}`
        }
      >
        <div
          className={
            formats ? undefined : "sm:col-start-2 sm:row-start-1 sm:self-end"
          }
        >
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="mt-1 text-xs">
            {description}
          </DialogDescription>
          {controls}
        </div>
        {formats ?? (
          <ImageActions key={imageKey ?? String(wide)} wide={wide} {...props} />
        )}
      </DialogContent>
    </Dialog>
  );
}

// Render before tapping Share to keep the browser's transient activation.
// A new key always starts with a fresh canvas and disabled actions.
export function ImageActions({
  square = false,
  canvasClassName,
  renderImage,
  wide,
  filename,
  alt,
  track,
  children,
  copyImage = false,
}) {
  const ref = useRef(null);
  const [render] = useState(() => renderImage);
  const [native] = useState(canNativeShareFiles);
  const [image, setImage] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    render(ref.current)
      .then((blob) => {
        if (!cancelled) setImage(blob);
      })
      .catch(() => {
        if (!cancelled) {
          setMessage("Couldn’t create the image. Close and try again.");
          track?.("story_error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [render, track]);
  async function share() {
    setBusy(true);
    try {
      const file = new File([image], filename, { type: "image/png" });
      track?.("story_native");
      await navigator.share({ files: [file] });
      track?.("story_shared");
      setMessage("Image handed to the share sheet.");
    } catch (error) {
      if (error.name === "AbortError") {
        track?.("story_cancel");
        setMessage("");
      } else {
        track?.("story_failed");
        setMessage("Couldn’t share directly. Try saving the image.");
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <canvas
        ref={ref}
        aria-label={alt}
        role="img"
        width={wide ? 1920 : 1080}
        height={wide || square ? 1080 : 1920}
        className={
          canvasClassName ??
          `mx-auto h-auto rounded-xl bg-slate-950 shadow-lg sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:w-full ${wide ? "w-full" : square ? "w-[min(80vw,46dvh)]" : "w-[min(56vw,26dvh)]"}`
        }
      />
      <div className="grid gap-2 sm:col-start-2 sm:row-start-2 sm:self-start">
        <div className="flex flex-wrap gap-2">
          {native && (
            <Button
              className="flex-1 px-2"
              disabled={!image || busy}
              onClick={share}
            >
              <Share2 />
              Share image
            </Button>
          )}
          <Button
            className="flex-1 px-2"
            disabled={!image}
            variant={native ? "outline" : "default"}
            onClick={() => {
              downloadBlob(image, filename);
              track?.("story_download");
              setMessage("Download started.");
            }}
          >
            <Download />
            Save image
          </Button>
        </div>
        {copyImage && (
          <Button
            variant="outline"
            disabled={!image}
            onClick={async () => {
              try {
                await navigator.clipboard.write([
                  new ClipboardItem({ "image/png": image }),
                ]);
                setMessage("Image copied.");
                track?.("copy_image");
              } catch {
                setMessage("Couldn’t copy. Try Save image.");
                track?.("copy_image_failed");
              }
            }}
          >
            <Copy />
            Copy image
          </Button>
        )}
        {children}
        {/* Always one line tall, so the image never shifts as it renders. */}
        <p
          role="status"
          className="flex min-h-4 items-center justify-center text-center text-xs font-medium"
        >
          {message ||
            (!image && (
              <>
                <LoaderCircle
                  aria-hidden="true"
                  className="text-muted-foreground size-4 animate-spin"
                />
                <span className="sr-only">Preparing image</span>
              </>
            ))}
        </p>
      </div>
    </>
  );
}
