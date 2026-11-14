import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  sendSurveySchema,
  surveyInputSchema,
  surveyResponseSchema,
  type SurveyInput,
  type SurveyResponseInput,
} from '@maoleaw/shared';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type JwtPayload } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { SurveysService } from './surveys.service';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

@Controller('/admin')
@UseGuards(JwtAuthGuard)
@Roles('ADMIN')
export class AdminSurveysController {
  constructor(private readonly surveys: SurveysService) {}

  @Get('/events/:eventId/surveys')
  list(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.surveys.listForEvent(eventId);
  }

  @Post('/events/:eventId/surveys')
  create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body(new ZodValidationPipe(surveyInputSchema)) body: SurveyInput,
  ) {
    return this.surveys.create(eventId, body);
  }

  /** multipart `image` → { path, url } for a question or option picture. */
  @Post('/surveys/images')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
  upload(@UploadedFile() image: { buffer: Buffer; mimetype: string } | undefined) {
    if (!image || !image.mimetype.startsWith('image/')) throw new BadRequestException('แนบได้เฉพาะไฟล์รูป');
    return this.surveys.uploadImage(image);
  }

  @Get('/surveys/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.getAdmin(id);
  }

  @Put('/surveys/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(surveyInputSchema)) body: SurveyInput) {
    return this.surveys.update(id, body);
  }

  @Delete('/surveys/:id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.remove(id);
  }

  @Post('/surveys/:id/send')
  @HttpCode(200)
  send(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sendSurveySchema)) body: { notify: boolean },
  ) {
    return this.surveys.send(id, body.notify);
  }

  @Post('/surveys/:id/close')
  @HttpCode(200)
  close(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.close(id);
  }

  @Post('/surveys/:id/reopen')
  @HttpCode(200)
  reopen(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.reopen(id);
  }

  /** Push the reminder card to everyone asked who hasn't answered (1 push each). */
  @Post('/surveys/:id/remind')
  @HttpCode(200)
  remind(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.remind(id);
  }

  @Get('/surveys/:id/results')
  results(@Param('id', ParseUUIDPipe) id: string) {
    return this.surveys.results(id);
  }
}

@Controller()
@UseGuards(JwtAuthGuard)
@Roles('MEMBER')
export class SurveysController {
  constructor(private readonly surveys: SurveysService) {}

  @Get('/events/:eventId/surveys')
  forEvent(@Param('eventId', ParseUUIDPipe) eventId: string, @CurrentUser() user: JwtPayload) {
    return this.surveys.listForMember(eventId, user.sub);
  }

  @Get('/members/me/surveys')
  pending(@CurrentUser() user: JwtPayload) {
    return this.surveys.listPending(user.sub);
  }

  @Get('/surveys/:id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtPayload) {
    return this.surveys.getForMember(id, user.sub);
  }

  @Put('/surveys/:id/response')
  submit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(surveyResponseSchema)) body: SurveyResponseInput,
  ) {
    return this.surveys.submit(id, user.sub, body);
  }
}
