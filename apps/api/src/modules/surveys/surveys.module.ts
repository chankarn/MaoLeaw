import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminSurveysController, SurveysController } from './surveys.controller';
import { SurveyImagesService } from './survey-images.service';
import { SurveyPushService } from './survey-push.service';
import { SurveysService } from './surveys.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminSurveysController, SurveysController],
  providers: [SurveysService, SurveyImagesService, SurveyPushService],
  exports: [SurveysService],
})
export class SurveysModule {}
