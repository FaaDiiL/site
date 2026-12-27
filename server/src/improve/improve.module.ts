import { Module } from '@nestjs/common'
import { ImproveController } from './improve.controller'
import { ImproveService } from './improve.service'
import { ImproveStore } from './improve.store'

@Module({
  controllers: [ImproveController],
  providers: [ImproveService, ImproveStore],
})
export class ImproveModule {}