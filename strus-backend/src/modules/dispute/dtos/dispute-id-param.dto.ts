import type { ParamsDictionary } from "express-serve-static-core";

import { z } from "zod";

export const disputeIdParamSchema = z.object({

  disputeId: z
    .string()
    .uuid(),

});

export interface DisputeIdParamDto
  extends ParamsDictionary {

  disputeId: string;

}
