import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import FunnyBirthdaySongGeneratorPage from "./FunnyBirthdaySongGeneratorPage";
import FunnyBirthdaySongPage from "./FunnyBirthdaySongPage";
import HappyBirthdaySongLyricsWithNamePage from "./HappyBirthdaySongLyricsWithNamePage";
import HowToMakeABirthdaySongWithNamePage from "./HowToMakeABirthdaySongWithNamePage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/funny-birthday-song-generator/": FunnyBirthdaySongGeneratorPage,
  "/funny-birthday-song/": FunnyBirthdaySongPage,
  "/happy-birthday-song-lyrics-with-name/": HappyBirthdaySongLyricsWithNamePage,
  "/how-to-make-a-birthday-song-with-name/": HowToMakeABirthdaySongWithNamePage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
};

