import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import FunnyBirthdaySongGeneratorPage from "./FunnyBirthdaySongGeneratorPage";
import HappyBirthdaySongLyricsWithNamePage from "./HappyBirthdaySongLyricsWithNamePage";
import HappyBirthdaySongDownloadWithNamePage from "./HappyBirthdaySongDownloadWithNamePage";
import AboutHappyBirthdaySongWithNamePage from "./AboutHappyBirthdaySongWithNamePage";
import HowToMakeABirthdaySongWithNamePage from "./HowToMakeABirthdaySongWithNamePage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";
import AupPage from "./AupPage";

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
  "/about-happy-birthday-song-with-name/": AboutHappyBirthdaySongWithNamePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/funny-birthday-song-generator/": FunnyBirthdaySongGeneratorPage,
  "/happy-birthday-song-lyrics-with-name/": HappyBirthdaySongLyricsWithNamePage,
  "/happy-birthday-song-download-with-name/": HappyBirthdaySongDownloadWithNamePage,
  "/how-to-make-a-birthday-song-with-name/": HowToMakeABirthdaySongWithNamePage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/aup/": AupPage,
};

