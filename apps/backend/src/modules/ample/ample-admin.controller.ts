import { Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { AdminGuard } from '@/common/guards';
import { AmpleService } from './ample.service';
import { AmplePackService } from './ample-pack.service';

@ApiTags('admin/ample')
@Controller('admin/ample')
@UseGuards(AdminGuard)
@ApiSecurity('privy-auth')
export class AmpleAdminController {
  constructor(
    private readonly ample: AmpleService,
    private readonly packs: AmplePackService,
  ) {}

  @Get('packs')
  @ApiOperation({ summary: 'Admin: free Ample packs, what was pulled and any errors' })
  packList() {
    return this.packs.adminList();
  }

  @Post('packs/sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: re-read pack states from Ample (never issues or opens a pack)' })
  packSync() {
    return this.packs.adminSync();
  }

  @Get('stakers')
  @ApiOperation({ summary: 'Admin: who staked from Loofta and how much' })
  stakers() {
    return this.ample.adminStakers();
  }
}
