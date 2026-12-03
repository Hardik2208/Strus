import type { ParamsDictionary } from "express-serve-static-core";

import { z } from "zod";

export const milestoneIdParamSchema = z.object({

  milestoneId: z
    .string()
    .uuid(),

});

export interface MilestoneIdParamDto
  extends ParamsDictionary {

  milestoneId: string;

}
