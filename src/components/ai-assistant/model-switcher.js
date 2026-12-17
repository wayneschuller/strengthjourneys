/**
 * Model switcher for the AI assistant header: a dropdown menu listing the
 * catalog models by provider.
 *
 * It sits where "Powered by xAI Grok" used to, so the model name is always
 * visible and one click away from changing. The choice is remembered per
 * browser and sent with each message; the server re-checks it against the
 * catalog and the lifter's access. Offerings come from
 * lib/ai/chat-model-catalog.js, filtered to the models the server can run.
 *
 * The default model carries a "Recommended" badge, so the preferred pick is
 * clear without a blurb that dates.
 *
 * Signed-in-only models stay visible to signed-out lifters as a sign-in nudge,
 * faded with a lock, above a Google sign-in row at the bottom: the same
 * pattern as the theme chooser (components/ui-shell/theme-chooser.js).
 *
 * The menu ends with an "About this AI lifting coach" section (coach-details.js)
 * for the curious: prompt version, what the latest reply used, and so on.
 */
import { CheckIcon, ChevronDownIcon, LockIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GoogleSignInMenuItem } from "@/components/onboarding/google-sign-in";
import { CoachDetailsSummary } from "@/components/ai-assistant/coach-details";
import {
  CHAT_MODELS,
  DEFAULT_CHAT_MODEL_ID,
  PROVIDER_NAMES,
  canUseChatModel,
  findChatModel,
} from "@/lib/ai/chat-model-catalog";
import { cn } from "@/lib/utils";

/**
 * @param {Object} props
 * @param {string} props.selectedId The catalog ID in use.
 * @param {(id: string) => void} props.onSelect
 * @param {boolean} props.isSignedIn
 * @param {string[]|null} [props.availableIds] From the server; null while loading, which offers the whole catalog.
 * @param {Object} props.details Props for CoachDetailsSummary.
 * @param {"sm"|"md"} [props.size]
 * @param {string} [props.className]
 */
export function ModelSwitcher({
  selectedId,
  onSelect,
  isSignedIn,
  availableIds = null,
  details,
  size = "md",
  className = "",
}) {
  const selected = findChatModel(selectedId);
  const offered = CHAT_MODELS.filter(
    (model) => !availableIds || availableIds.includes(model.id),
  );
  const providers = [...new Set(offered.map((model) => model.provider))];
  const hasLockedModels = offered.some(
    (model) => !canUseChatModel(model, isSignedIn),
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Choose the AI model"
          className={cn(
            "text-foreground inline-flex items-center gap-1.5 rounded-sm transition-opacity hover:opacity-80",
            className,
          )}
        >
          {selected && (
            <ProviderLogo
              provider={selected.provider}
              className={size === "sm" ? "size-4" : "size-5"}
            />
          )}
          <span
            className={
              size === "sm" ? "text-xs font-medium" : "text-sm font-medium"
            }
          >
            {selected?.label ?? "Choose a model"}
          </span>
          <ChevronDownIcon className="size-3.5 opacity-70" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        {providers.map((provider, index) => (
          <DropdownMenuGroup key={provider}>
            {index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
              {PROVIDER_NAMES[provider]}
            </DropdownMenuLabel>
            {offered
              .filter((model) => model.provider === provider)
              .map((model) => {
                const isLocked = !canUseChatModel(model, isSignedIn);
                return (
                  <DropdownMenuItem
                    key={model.id}
                    disabled={isLocked}
                    onSelect={() => onSelect(model.id)}
                    className={cn(
                      "cursor-pointer items-start gap-2.5",
                      isLocked && "cursor-default opacity-50",
                    )}
                  >
                    <ProviderLogo
                      provider={model.provider}
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <ModelText model={model} />
                    {isLocked ? (
                      <LockIcon className="mt-1 size-3 shrink-0" />
                    ) : (
                      model.id === selectedId && (
                        <CheckIcon className="mt-0.5 size-4 shrink-0" />
                      )
                    )}
                  </DropdownMenuItem>
                );
              })}
          </DropdownMenuGroup>
        ))}
        {hasLockedModels && (
          <>
            <DropdownMenuSeparator />
            <GoogleSignInMenuItem
              cta="ai_model_switcher"
              callbackUrl="/ai-lifting-assistant"
            >
              <span>
                <span className="font-medium">Sign in with Google</span>
                <span className="text-muted-foreground block text-xs">
                  Unlock every model
                </span>
              </span>
            </GoogleSignInMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <CoachDetailsSummary {...details} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ModelText({ model }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1.5 text-sm font-medium">
        {model.label}
        {model.id === DEFAULT_CHAT_MODEL_ID && (
          <span className="bg-primary/10 text-primary rounded-full px-1.5 py-px text-[10px] leading-4 font-medium">
            Recommended
          </span>
        )}
      </span>
      <span className="text-muted-foreground block text-xs">{model.blurb}</span>
      <span className="text-muted-foreground/80 block text-[11px]">
        {model.openWeights ? "Open weights" : "Closed weights"} · {model.cost}
      </span>
    </span>
  );
}

/**
 * Inline provider marks, so the header needs no third-party image requests.
 *
 * @param {{ provider: "xai"|"openai"|"anthropic"|"deepseek"|"meta", className?: string }} props
 */
export function ProviderLogo({ provider, className = "" }) {
  if (provider === "openai") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden="true"
      >
        <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
      </svg>
    );
  }
  if (SINGLE_PATH_MARKS[provider]) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden="true"
      >
        <path d={SINGLE_PATH_MARKS[provider]} />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 841.89 595.28"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <polygon points="557.09,211.99 565.4,538.36 631.96,538.36 640.28,93.18" />
      <polygon points="640.28,56.91 538.72,56.91 379.35,284.53 430.13,357.05" />
      <polygon points="201.61,538.36 303.17,538.36 353.96,465.84 303.17,393.31" />
      <polygon points="201.61,211.99 430.13,538.36 531.69,538.36 303.17,211.99" />
    </svg>
  );
}

const ANTHROPIC_MARK =
  "M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z";

const DEEPSEEK_MARK =
  "M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45";

const META_MARK =
  "M6.915 4.03c-1.968 0-3.683 1.28-4.871 3.113C.704 9.208 0 11.883 0 14.449c0 .706.07 1.369.21 1.973a6.624 6.624 0 0 0 .265.86 5.297 5.297 0 0 0 .371.761c.696 1.159 1.818 1.927 3.593 1.927 1.497 0 2.633-.671 3.965-2.444.76-1.012 1.144-1.626 2.663-4.32l.756-1.339.186-.325c.061.1.121.196.183.3l2.152 3.595c.724 1.21 1.665 2.556 2.47 3.314 1.046.987 1.992 1.22 3.06 1.22 1.075 0 1.876-.355 2.455-.843a3.743 3.743 0 0 0 .81-.973c.542-.939.861-2.127.861-3.745 0-2.72-.681-5.357-2.084-7.45-1.282-1.912-2.957-2.93-4.716-2.93-1.047 0-2.088.467-3.053 1.308-.652.57-1.257 1.29-1.82 2.05-.69-.875-1.335-1.547-1.958-2.056-1.182-.966-2.315-1.303-3.454-1.303zm10.16 2.053c1.147 0 2.188.758 2.992 1.999 1.132 1.748 1.647 4.195 1.647 6.4 0 1.548-.368 2.9-1.839 2.9-.58 0-1.027-.23-1.664-1.004-.496-.601-1.343-1.878-2.832-4.358l-.617-1.028a44.908 44.908 0 0 0-1.255-1.98c.07-.109.141-.224.211-.327 1.12-1.667 2.118-2.602 3.358-2.602zm-10.201.553c1.265 0 2.058.791 2.675 1.446.307.327.737.871 1.234 1.579l-1.02 1.566c-.757 1.163-1.882 3.017-2.837 4.338-1.191 1.649-1.81 1.817-2.486 1.817-.524 0-1.038-.237-1.383-.794-.263-.426-.464-1.13-.464-2.046 0-2.221.63-4.535 1.66-6.088.454-.687.964-1.226 1.533-1.533a2.264 2.264 0 0 1 1.088-.285z";

// Marks drawn as one path on a 24-unit square.
const SINGLE_PATH_MARKS = {
  anthropic: ANTHROPIC_MARK,
  deepseek: DEEPSEEK_MARK,
  meta: META_MARK,
};
