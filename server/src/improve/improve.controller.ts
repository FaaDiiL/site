import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common'
import { IsArray, IsIn, IsString, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'
import { ImproveService } from './improve.service'
import type {
  ImproveSuggestion,
  ImproveSubmitResult,
} from './improve.types'

export class ImproveSuggestionDto {
  @IsIn(['lesson', 'workflow', 'idea'])
  category!: string

  @IsString()
  text!: string
}

export class SubmitImproveDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImproveSuggestionDto)
  suggestions!: ImproveSuggestionDto[]
}

@Controller('improve')
export class ImproveController {
  constructor(private readonly improveService: ImproveService) {}

  /**
   * Maskinläsbar AI-märkning (art. 50): header och payload-metadata anger
   * att svaret innehåller AI-genererad text, så externa läsare kan se det
   * utan att läsa kroppen.
   */
  @Get()
  @Header('X-AI-Generated', 'true')
  async list(): Promise<{ source: 'ai'; suggestions: ImproveSuggestion[] }> {
    return {
      source: 'ai',
      suggestions: await this.improveService.listVisible(),
    }
  }

  /** Kör self-review-flödet med nya förslag; dedupliceras internt. */
  @Post()
  @HttpCode(200)
  @Header('X-AI-Generated', 'true')
  async submit(
    @Body() dto: SubmitImproveDto,
  ): Promise<{ source: 'ai'; results: ImproveSubmitResult[] }> {
    return {
      source: 'ai',
      results: await this.improveService.submit(dto.suggestions),
    }
  }

  @Post(':id/reject')
  @HttpCode(200)
  async reject(@Param('id') id: string): Promise<ImproveSuggestion> {
    return this.improveService.reject(id)
  }

  /** Merge-loggrader: varför ett förslag döljs eller slagits ihop. */
  @Get('log')
  async log(): Promise<{ lines: string[] }> {
    return { lines: await this.improveService.readLog() }
  }
}