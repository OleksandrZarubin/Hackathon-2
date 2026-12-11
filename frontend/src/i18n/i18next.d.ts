import "i18next";
import type { I18nNamespace } from "./en";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: I18nNamespace };
  }
}
