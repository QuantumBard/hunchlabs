import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type JoinWaitlistInput, joinWaitlistSchema } from '@hunchlabs/contracts';

import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { ApiRequest } from '../../../common/request';
import { envelope } from '../../../common/response';
import { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import { Public } from '../../identity/decorators';
import { WaitlistService } from '../services/waitlist.service';
import { requestMeta } from './request-meta';

@ApiTags('growth')
@Controller('waitlist')
export class WaitlistController {
  constructor(
    private readonly waitlist: WaitlistService,
    private readonly hasher: PiiHasher,
  ) {}

  /**
   * `POST /v1/waitlist` (public; Turnstile when configured; 10/10 min per IP, 3/day per contact).
   * Always 200 with the same shape, so the response never reveals whether a contact was known.
   */
  @Public()
  @Post()
  @HttpCode(200)
  async join(@Body(new ZodValidationPipe(joinWaitlistSchema)) input: JoinWaitlistInput, @Req() request: ApiRequest) {
    return envelope(request, await this.waitlist.join(input, requestMeta(request, this.hasher)));
  }
}
