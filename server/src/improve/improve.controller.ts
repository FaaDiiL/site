import {
  Body,
  Controller,
  Get,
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
   * Förslag som ska visas ägaren. Varje förslag bär source: 'ai' så att
   * mottagaren (UI eller export) alltid kan se att texten är AI-gjord,
   * även efter sammanslagning med återkomster.
   */
  @Get()
  async list(): Promise<ImproveSuggestion[]> {
    return this.improveService.listVisible()
  }

  /** Kör self-review-flödet med nya förslag; dedupliceras internt. */
  @Post()
  @HttpCode(200)
  async submit(
    @Body() dto: SubmitImproveDto,
  ): Promise<ImproveSubmitResult[]> {
    return this.improveService.submit(dto.suggestions)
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