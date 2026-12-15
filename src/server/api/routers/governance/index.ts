import { createTRPCRouter } from "~/server/api/trpc";

import { governanceActivityRouter } from "./activity";
import { governanceAmendmentRouter } from "./amendment";
import { governanceAttachmentRouter } from "./attachment";
import { governanceBlockRouter } from "./block";
import { governanceCategoryRouter } from "./category";
import { governanceCheckInRouter } from "./check-in";
import { governanceCommentRouter } from "./comment";
import { governanceEndorsementRouter } from "./endorsement";
import { governanceFollowRouter } from "./follow";
import { governanceHubRouter } from "./hub";
import { governanceImplementationRouter } from "./implementation";
import { governanceMeetingRouter } from "./meeting";
import { governanceModerationRouter } from "./moderation";
import { governanceNotificationRouter } from "./notification";
import { governanceProcessRouter } from "./process";
import { governanceProposalRouter } from "./proposal";
import { governanceRatificationRouter } from "./ratification";
import { governanceValuationRouter } from "./valuation";
import { governanceVersionRouter } from "./version";

export const governanceRouter = createTRPCRouter({
  process: governanceProcessRouter,
  category: governanceCategoryRouter,
  hub: governanceHubRouter,
  proposal: governanceProposalRouter,
  valuation: governanceValuationRouter,
  comment: governanceCommentRouter,
  endorsement: governanceEndorsementRouter,
  follow: governanceFollowRouter,
  meeting: governanceMeetingRouter,
  moderation: governanceModerationRouter,
  amendment: governanceAmendmentRouter,
  notification: governanceNotificationRouter,
  version: governanceVersionRouter,
  activity: governanceActivityRouter,
  block: governanceBlockRouter,
  checkIn: governanceCheckInRouter,
  implementation: governanceImplementationRouter,
  attachment: governanceAttachmentRouter,
  ratification: governanceRatificationRouter,
});
