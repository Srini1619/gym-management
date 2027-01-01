-- Add optional Age and Gender fields to members and member_inquiries
alter table public.members
  add column if not exists age integer,
  add column if not exists gender text;

alter table public.members
  drop constraint if exists members_age_check,
  add constraint members_age_check
    check (age is null or age between 10 and 110);

alter table public.members
  drop constraint if exists members_gender_check,
  add constraint members_gender_check
    check (gender is null or gender in ('Male', 'Female', 'Other'));

alter table public.member_inquiries
  add column if not exists age integer,
  add column if not exists gender text;

alter table public.member_inquiries
  drop constraint if exists member_inquiries_age_check,
  add constraint member_inquiries_age_check
    check (age is null or age between 10 and 110);

alter table public.member_inquiries
  drop constraint if exists member_inquiries_gender_check,
  add constraint member_inquiries_gender_check
    check (gender is null or gender in ('Male', 'Female', 'Other'));
