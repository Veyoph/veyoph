use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer as SystemTransfer};
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

declare_id!("DQvAhqSVGn2EESR4kKo3EedvQtFUeAGNwxDRVf5t2993");

/// Buyer self-refund grace window if container delivery has not been confirmed (30 minutes).
pub const PROVISIONING_GRACE_SECONDS: i64 = 1_800;

#[program]
pub mod veyoph_compute_escrow {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        operator: Pubkey,
        treasury: Pubkey,
    ) -> Result<()> {
        let cfg = &mut ctx.accounts.config;
        cfg.authority = ctx.accounts.authority.key();
        cfg.operator = operator;
        cfg.treasury = treasury;
        cfg.bump = ctx.bumps.config;
        Ok(())
    }

    pub fn lock_native_lease(
        ctx: Context<LockNativeLease>,
        lease_id: [u8; 32],
        lamports: u64,
        duration_seconds: u64,
    ) -> Result<()> {
        require!(lamports > 0, EscrowError::ZeroAmount);
        require!(duration_seconds >= 900, EscrowError::DurationTooShort);

        let now = Clock::get()?.unix_timestamp;
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                SystemTransfer {
                    from: ctx.accounts.buyer.to_account_info(),
                    to: ctx.accounts.lease_state.to_account_info(),
                },
            ),
            lamports,
        )?;

        let lease = &mut ctx.accounts.lease_state;
        lease.lease_id = lease_id;
        lease.buyer = ctx.accounts.buyer.key();
        lease.mint = Pubkey::default();
        lease.is_native = true;
        lease.decimals = 9;
        lease.locked_amount = lamports;
        lease.released_amount = 0;
        lease.refunded_amount = 0;
        lease.duration_seconds = duration_seconds;
        lease.locked_at = now;
        lease.delivered_at = 0;
        lease.status = LeaseStatus::Locked as u8;
        lease.bump = ctx.bumps.lease_state;

        emit!(LeaseLockedEvent {
            lease_id,
            buyer: lease.buyer,
            mint: lease.mint,
            amount: lamports,
            duration_seconds,
            locked_at: now,
        });
        Ok(())
    }

    pub fn lock_spl_lease(
        ctx: Context<LockSplLease>,
        lease_id: [u8; 32],
        amount: u64,
        duration_seconds: u64,
    ) -> Result<()> {
        require!(amount > 0, EscrowError::ZeroAmount);
        require!(duration_seconds >= 900, EscrowError::DurationTooShort);

        let now = Clock::get()?.unix_timestamp;
        let decimals = ctx.accounts.mint.decimals;

        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.buyer_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault_token_account.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            ),
            amount,
            decimals,
        )?;

        let lease = &mut ctx.accounts.lease_state;
        lease.lease_id = lease_id;
        lease.buyer = ctx.accounts.buyer.key();
        lease.mint = ctx.accounts.mint.key();
        lease.is_native = false;
        lease.decimals = decimals;
        lease.locked_amount = amount;
        lease.released_amount = 0;
        lease.refunded_amount = 0;
        lease.duration_seconds = duration_seconds;
        lease.locked_at = now;
        lease.delivered_at = 0;
        lease.status = LeaseStatus::Locked as u8;
        lease.bump = ctx.bumps.lease_state;

        emit!(LeaseLockedEvent {
            lease_id,
            buyer: lease.buyer,
            mint: lease.mint,
            amount,
            duration_seconds,
            locked_at: now,
        });
        Ok(())
    }

    pub fn confirm_delivery(ctx: Context<OperatorLeaseAction>, lease_id: [u8; 32]) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.operator.key(),
            ctx.accounts.config.operator,
            EscrowError::UnauthorizedOperator
        );
        let lease = &mut ctx.accounts.lease_state;
        require!(lease.lease_id == lease_id, EscrowError::LeaseMismatch);
        require!(
            lease.status == LeaseStatus::Locked as u8,
            EscrowError::InvalidStatusTransition
        );

        lease.delivered_at = Clock::get()?.unix_timestamp;
        lease.status = LeaseStatus::Active as u8;
        Ok(())
    }

    pub fn claim_expired_lock_refund(
        ctx: Context<ClaimExpiredNativeRefund>,
        lease_id: [u8; 32],
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let lease = &mut ctx.accounts.lease_state;
        require!(lease.lease_id == lease_id, EscrowError::LeaseMismatch);
        require!(lease.is_native, EscrowError::AssetKindMismatch);
        require_keys_eq!(
            ctx.accounts.buyer.key(),
            lease.buyer,
            EscrowError::UnauthorizedBuyer
        );
        require!(
            lease.status == LeaseStatus::Locked as u8,
            EscrowError::AlreadyDeliveredOrClosed
        );
        require!(
            now >= lease.locked_at.saturating_add(PROVISIONING_GRACE_SECONDS),
            EscrowError::GraceWindowStillActive
        );

        let refundable = lease
            .locked_amount
            .saturating_sub(lease.released_amount)
            .saturating_sub(lease.refunded_amount);
        require!(refundable > 0, EscrowError::NothingToRefund);

        lease.refunded_amount = lease.refunded_amount.saturating_add(refundable);
        lease.status = LeaseStatus::Refunded as u8;

        **lease.to_account_info().try_borrow_mut_lamports()? -= refundable;
        **ctx.accounts.buyer.to_account_info().try_borrow_mut_lamports()? += refundable;

        Ok(())
    }

    pub fn settle_pro_rata(
        ctx: Context<SettleProRataNative>,
        lease_id: [u8; 32],
        payout_amount: u64,
    ) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.operator.key(),
            ctx.accounts.config.operator,
            EscrowError::UnauthorizedOperator
        );
        let lease = &mut ctx.accounts.lease_state;
        require!(lease.lease_id == lease_id, EscrowError::LeaseMismatch);
        require!(lease.is_native, EscrowError::AssetKindMismatch);
        require!(
            lease.status == LeaseStatus::Locked as u8
                || lease.status == LeaseStatus::Active as u8,
            EscrowError::InvalidStatusTransition
        );

        let remaining = lease
            .locked_amount
            .saturating_sub(lease.released_amount)
            .saturating_sub(lease.refunded_amount);
        let to_treasury = payout_amount.min(remaining);
        let to_buyer = remaining.saturating_sub(to_treasury);

        lease.released_amount = lease.released_amount.saturating_add(to_treasury);
        lease.refunded_amount = lease.refunded_amount.saturating_add(to_buyer);
        lease.status = LeaseStatus::Settled as u8;

        if to_treasury > 0 {
            **lease.to_account_info().try_borrow_mut_lamports()? -= to_treasury;
            **ctx
                .accounts
                .treasury
                .to_account_info()
                .try_borrow_mut_lamports()? += to_treasury;
        }
        if to_buyer > 0 {
            **lease.to_account_info().try_borrow_mut_lamports()? -= to_buyer;
            **ctx.accounts.buyer.to_account_info().try_borrow_mut_lamports()? += to_buyer;
        }

        Ok(())
    }
}

#[repr(u8)]
pub enum LeaseStatus {
    Locked = 1,
    Active = 2,
    Settled = 3,
    Refunded = 4,
}

#[account]
pub struct EscrowConfig {
    pub authority: Pubkey,
    pub operator: Pubkey,
    pub treasury: Pubkey,
    pub bump: u8,
}

#[account]
pub struct LeaseEscrowState {
    pub lease_id: [u8; 32],
    pub buyer: Pubkey,
    pub mint: Pubkey,
    pub is_native: bool,
    pub decimals: u8,
    pub locked_amount: u64,
    pub released_amount: u64,
    pub refunded_amount: u64,
    pub duration_seconds: u64,
    pub locked_at: i64,
    pub delivered_at: i64,
    pub status: u8,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 32 + 32 + 1,
        seeds = [b"config"],
        bump
    )]
    pub config: Account<'info, EscrowConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(lease_id: [u8; 32])]
pub struct LockNativeLease<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(
        init,
        payer = buyer,
        space = 8 + 32 + 32 + 32 + 1 + 1 + 8 + 8 + 8 + 8 + 8 + 8 + 1 + 1,
        seeds = [b"lease", lease_id.as_ref()],
        bump
    )]
    pub lease_state: Account<'info, LeaseEscrowState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(lease_id: [u8; 32])]
pub struct LockSplLease<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(mut, constraint = buyer_token_account.owner == buyer.key(), constraint = buyer_token_account.mint == mint.key())]
    pub buyer_token_account: Account<'info, TokenAccount>,
    #[account(mut, constraint = vault_token_account.mint == mint.key())]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = buyer,
        space = 8 + 32 + 32 + 32 + 1 + 1 + 8 + 8 + 8 + 8 + 8 + 8 + 1 + 1,
        seeds = [b"lease", lease_id.as_ref()],
        bump
    )]
    pub lease_state: Account<'info, LeaseEscrowState>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(lease_id: [u8; 32])]
pub struct OperatorLeaseAction<'info> {
    pub operator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, EscrowConfig>,
    #[account(mut, seeds = [b"lease", lease_id.as_ref()], bump = lease_state.bump)]
    pub lease_state: Account<'info, LeaseEscrowState>,
}

#[derive(Accounts)]
#[instruction(lease_id: [u8; 32])]
pub struct ClaimExpiredNativeRefund<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(mut, seeds = [b"lease", lease_id.as_ref()], bump = lease_state.bump)]
    pub lease_state: Account<'info, LeaseEscrowState>,
}

#[derive(Accounts)]
#[instruction(lease_id: [u8; 32])]
pub struct SettleProRataNative<'info> {
    pub operator: Signer<'info>,
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, EscrowConfig>,
    /// CHECK: Verified against config.treasury
    #[account(mut, address = config.treasury)]
    pub treasury: UncheckedAccount<'info>,
    /// CHECK: Verified against lease_state.buyer
    #[account(mut, address = lease_state.buyer)]
    pub buyer: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"lease", lease_id.as_ref()], bump = lease_state.bump)]
    pub lease_state: Account<'info, LeaseEscrowState>,
}

#[event]
pub struct LeaseLockedEvent {
    pub lease_id: [u8; 32],
    pub buyer: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub duration_seconds: u64,
    pub locked_at: i64,
}

#[error_code]
pub enum EscrowError {
    #[msg("Escrow lock amount must be greater than zero.")]
    ZeroAmount,
    #[msg("Lease duration must be at least 900 seconds.")]
    DurationTooShort,
    #[msg("Caller is not the configured Veyoph operator.")]
    UnauthorizedOperator,
    #[msg("Caller is not the original lease buyer.")]
    UnauthorizedBuyer,
    #[msg("Lease identifier mismatch.")]
    LeaseMismatch,
    #[msg("Asset kind does not match instruction.")]
    AssetKindMismatch,
    #[msg("Invalid lease status transition.")]
    InvalidStatusTransition,
    #[msg("Container delivery was already confirmed or lease is closed.")]
    AlreadyDeliveredOrClosed,
    #[msg("Provisioning 30-minute grace window has not expired yet.")]
    GraceWindowStillActive,
    #[msg("No remaining balance to refund.")]
    NothingToRefund,
}
