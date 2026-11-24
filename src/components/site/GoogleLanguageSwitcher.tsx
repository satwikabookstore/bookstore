import { Languages } from "lucide-react";
import { useEffect, useState } from "react";
import { applyMarathiFallback, restoreEnglishContent } from "@/lib/marathi-translation";

const LANGUAGE_KEY = "satwika-book-store-language";
const LANGUAGE_EVENT = "satwika-language-change";
const GOOGLE_SCRIPT_ID = "google-translate-script";
const GOOGLE_ELEMENT_ID = "google_translate_element";

type StoreLanguage = "en" | "mr";

declare global {
  interface Window {
    google?: {
      translate?: {
        TranslateElement?: new (options: Record<string, unknown>, elementId: string) => unknown;
      };
    };
    googleTranslateElementInit?: () => void;
  }
}

function expireGoogleTranslationCookie() {
  const hostname = window.location.hostname;
  const domains = ["", hostname, `.${hostname}`];

  for (const domain of domains) {
    document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain ? `; domain=${domain}` : ""}`;
  }
}

function initializeGoogleTranslate() {
  const target = document.getElementById(GOOGLE_ELEMENT_ID);
  const TranslateElement = window.google?.translate?.TranslateElement;
  if (!target || !TranslateElement || target.childElementCount > 0) return;

  new TranslateElement(
    {
      pageLanguage: "en",
      includedLanguages: "en,mr",
      autoDisplay: false,
    },
    GOOGLE_ELEMENT_ID,
  );
}

function requestMarathiTranslation(attempt = 0) {
  const googleSelect = document.querySelector<HTMLSelectElement>(".goog-te-combo");
  if (googleSelect) {
    googleSelect.value = "mr";
    googleSelect.dispatchEvent(new Event("change", { bubbles: true }));
    document.documentElement.lang = "mr";
    return;
  }

  if (attempt < 30) window.setTimeout(() => requestMarathiTranslation(attempt + 1), 150);
}

function googleTranslationIsActive() {
  return document.documentElement.classList.contains("translated-ltr") || document.body.classList.contains("translated-ltr");
}

function useMarathiTranslation() {
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  if (localHost) {
    applyMarathiFallback();
    return;
  }

  requestMarathiTranslation();
  window.setTimeout(() => {
    if (!googleTranslationIsActive()) applyMarathiFallback();
  }, 2500);
}

export function GoogleLanguageSwitcher({ className = "" }: { className?: string }) {
  const [language, setLanguage] = useState<StoreLanguage>("en");

  useEffect(() => {
    const saved = window.localStorage.getItem(LANGUAGE_KEY) === "mr" ? "mr" : "en";
    setLanguage(saved);
    document.documentElement.lang = saved;

    window.googleTranslateElementInit = () => {
      initializeGoogleTranslate();
      if (saved === "mr") useMarathiTranslation();
    };

    if (saved === "mr") useMarathiTranslation();

    if (window.google?.translate?.TranslateElement) {
      window.googleTranslateElementInit();
    } else if (!document.getElementById(GOOGLE_SCRIPT_ID)) {
      const script = document.createElement("script");
      script.id = GOOGLE_SCRIPT_ID;
      script.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
      script.async = true;
      document.body.appendChild(script);
    }

    const syncLanguage = (event: Event) => {
      const nextLanguage = (event as CustomEvent<StoreLanguage>).detail;
      if (nextLanguage === "en" || nextLanguage === "mr") setLanguage(nextLanguage);
    };
    window.addEventListener(LANGUAGE_EVENT, syncLanguage);
    return () => window.removeEventListener(LANGUAGE_EVENT, syncLanguage);
  }, []);

  function changeLanguage(nextLanguage: StoreLanguage) {
    setLanguage(nextLanguage);
    window.localStorage.setItem(LANGUAGE_KEY, nextLanguage);
    window.dispatchEvent(new CustomEvent<StoreLanguage>(LANGUAGE_EVENT, { detail: nextLanguage }));

    if (nextLanguage === "mr") {
      useMarathiTranslation();
      return;
    }

    restoreEnglishContent();
    expireGoogleTranslationCookie();
    document.documentElement.lang = "en";
    window.location.reload();
  }

  return (
    <div className={`notranslate items-center gap-2 ${className}`} translate="no">
      <Languages className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <label htmlFor={`store-language-${className.includes("mobile") ? "mobile" : "desktop"}`} className="sr-only">
        Choose website language
      </label>
      <select
        id={`store-language-${className.includes("mobile") ? "mobile" : "desktop"}`}
        value={language}
        onChange={(event) => changeLanguage(event.target.value as StoreLanguage)}
        className="h-9 min-w-28 rounded-lg border border-primary/20 bg-white px-2 text-sm font-bold text-slate-800 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
        aria-label="Website language, translated by Google"
      >
        <option value="en">English</option>
        <option value="mr">मराठी</option>
      </select>
      <span className="hidden text-[0.62rem] leading-tight text-muted-foreground xl:block">Powered by<br />Google</span>
      {!className.includes("mobile") && (
        <div id={GOOGLE_ELEMENT_ID} className="absolute size-px overflow-hidden opacity-0" aria-hidden="true" />
      )}
    </div>
  );
}
