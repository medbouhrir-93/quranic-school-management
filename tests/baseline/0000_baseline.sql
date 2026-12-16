CREATE TABLE "achievements" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"title" text NOT NULL,
	"type" text DEFAULT 'badge' NOT NULL,
	"description" text NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"certificate_code" text,
	"earned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"audience" text DEFAULT 'Everyone' NOT NULL,
	"author_id" integer,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"halaqa_id" integer,
	"halaqa_name" text NOT NULL,
	"student_id" integer NOT NULL,
	"recorded_by" integer,
	"date" text NOT NULL,
	"status" text DEFAULT 'present' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_enrollments" (
	"id" serial PRIMARY KEY NOT NULL,
	"halaqa_id" integer,
	"halaqa_name" text NOT NULL,
	"student_id" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"transferred_to_halaqa_id" integer,
	"transferred_to_name" text,
	"note" text,
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "aq_evaluations" (
	"id" serial PRIMARY KEY NOT NULL,
	"halaqa_id" integer,
	"halaqa_name" text NOT NULL,
	"student_id" integer NOT NULL,
	"teacher_id" integer,
	"passage" text NOT NULL,
	"score" integer DEFAULT 85 NOT NULL,
	"rating" text DEFAULT 'good' NOT NULL,
	"feedback" text NOT NULL,
	"date" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_halaqa_teachers" (
	"id" serial PRIMARY KEY NOT NULL,
	"halaqa_id" integer NOT NULL,
	"teacher_id" integer NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_halaqas" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"schedule" text DEFAULT '' NOT NULL,
	"description" text,
	"delivery_mode" text DEFAULT 'onsite' NOT NULL,
	"meeting_url" text,
	"whiteboard_url" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_progress" (
	"id" serial PRIMARY KEY NOT NULL,
	"halaqa_id" integer,
	"halaqa_name" text NOT NULL,
	"student_id" integer NOT NULL,
	"teacher_id" integer,
	"type" text DEFAULT 'hifz' NOT NULL,
	"surah" text NOT NULL,
	"from_ayah" integer DEFAULT 1 NOT NULL,
	"to_ayah" integer DEFAULT 1 NOT NULL,
	"pages" integer DEFAULT 0 NOT NULL,
	"rating" text DEFAULT 'good' NOT NULL,
	"notes" text,
	"date" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_school_expenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"vendor" text NOT NULL,
	"amount" integer NOT NULL,
	"date" text NOT NULL,
	"notes" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_sessions" (
	"token" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_studio_errors" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"source" text NOT NULL,
	"code" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_studio_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"recording_allowed" boolean DEFAULT true NOT NULL,
	"consent_required" boolean DEFAULT true NOT NULL,
	"retention_days" integer DEFAULT 180 NOT NULL,
	"approved_reciters" jsonb DEFAULT '["ar.husary","ar.minshawi","ar.mahermuaiqly","ar.abdulbasitmurattal"]'::jsonb NOT NULL,
	"quran_lab_key" text,
	"privacy_notice" text DEFAULT 'التسجيلات خاصة بالطالب ومعلم الحلقة وإدارة أهل القرآن، وتُحفظ وفق سياسة الاحتفاظ المعتمدة.' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_studio_takes" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"halaqa_id" integer,
	"halaqa_name" text,
	"task_id" integer,
	"mode" text DEFAULT 'reading' NOT NULL,
	"surah_number" integer NOT NULL,
	"surah_name" text NOT NULL,
	"from_ayah" integer DEFAULT 1 NOT NULL,
	"to_ayah" integer DEFAULT 1 NOT NULL,
	"reciter_id" text DEFAULT 'ar.husary' NOT NULL,
	"audio_data" text,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"transcript" text DEFAULT '' NOT NULL,
	"engine_used" text DEFAULT 'browser-speech' NOT NULL,
	"consent_given" boolean DEFAULT true NOT NULL,
	"analysis" jsonb,
	"status" text DEFAULT 'saved' NOT NULL,
	"teacher_comment" text,
	"teacher_audio" text,
	"teacher_reviewed_by" integer,
	"teacher_overrides" jsonb DEFAULT '{"dismissedIndices":[],"confirmedIndices":[]}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"halaqa_id" integer,
	"halaqa_name" text NOT NULL,
	"student_id" integer NOT NULL,
	"teacher_id" integer,
	"type" text DEFAULT 'hifz' NOT NULL,
	"title" text NOT NULL,
	"passage" text NOT NULL,
	"instructions" text,
	"due_date" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"student_note" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aq_tuition_payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"amount" integer NOT NULL,
	"due_date" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"paid_at" text,
	"method" text,
	"receipt_no" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aq_tuition_payments_receipt_no_unique" UNIQUE("receipt_no")
);
--> statement-breakpoint
CREATE TABLE "aq_users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'student' NOT NULL,
	"phone" text,
	"notes" text,
	"can_manage_halaqas" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"language" text DEFAULT 'ar' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aq_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "aq_whiteboards" (
	"halaqa_id" integer PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"strokes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer,
	"class_id" integer,
	"teacher_id" integer,
	"title" text NOT NULL,
	"type" text DEFAULT 'Hifz' NOT NULL,
	"surah_name" text NOT NULL,
	"from_ayah" integer DEFAULT 1 NOT NULL,
	"to_ayah" integer DEFAULT 1 NOT NULL,
	"due_date" text NOT NULL,
	"instructions" text NOT NULL,
	"status" text DEFAULT 'assigned' NOT NULL,
	"score" integer,
	"feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"class_id" integer,
	"date" text NOT NULL,
	"status" text DEFAULT 'present' NOT NULL,
	"notes" text,
	CONSTRAINT "attendance_student_date" UNIQUE("student_id","date")
);
--> statement-breakpoint
CREATE TABLE "challenge_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"challenge_id" integer NOT NULL,
	"student_id" integer,
	"class_id" integer,
	"participant_name" text NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "challenge_participant" UNIQUE("challenge_id","participant_name")
);
--> statement-breakpoint
CREATE TABLE "challenges" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"type" text DEFAULT 'class' NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text NOT NULL,
	"target" integer DEFAULT 7 NOT NULL,
	"metric" text DEFAULT 'consistent days' NOT NULL,
	"reward_points" integer DEFAULT 100 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "classes" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"level" text NOT NULL,
	"teacher_id" integer,
	"room" text NOT NULL,
	"schedule" text NOT NULL,
	"capacity" integer DEFAULT 12 NOT NULL,
	"color" text DEFAULT '#1f6b4f' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"default_reciter" text,
	"delivery_mode" text DEFAULT 'onsite' NOT NULL,
	"meeting_url" text,
	"whiteboard_url" text
);
--> statement-breakpoint
CREATE TABLE "daily_goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"date" text NOT NULL,
	"memorization_target" integer DEFAULT 3 NOT NULL,
	"revision_target" integer DEFAULT 10 NOT NULL,
	"memorized_completed" integer DEFAULT 0 NOT NULL,
	"revised_completed" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_goal_student_date" UNIQUE("student_id","date")
);
--> statement-breakpoint
CREATE TABLE "evaluations" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"teacher_id" integer,
	"scheduled_for" text NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"surah_name" text NOT NULL,
	"score" integer,
	"tajweed" integer,
	"fluency" integer,
	"mistakes" text,
	"comments" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"type" text DEFAULT 'School' NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text,
	"description" text NOT NULL,
	"location" text DEFAULT 'Main campus' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"vendor" text NOT NULL,
	"amount" integer NOT NULL,
	"date" text NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "learning_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"daily_new_ayahs" integer DEFAULT 3 NOT NULL,
	"daily_revision_ayahs" integer DEFAULT 10 NOT NULL,
	"sessions_per_week" integer DEFAULT 5 NOT NULL,
	"focus" text DEFAULT 'Fluency and retention' NOT NULL,
	"pace" text DEFAULT 'Steady' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_plans_student_id_unique" UNIQUE("student_id")
);
--> statement-breakpoint
CREATE TABLE "memorizations" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"surah_number" integer NOT NULL,
	"surah_name" text NOT NULL,
	"from_ayah" integer NOT NULL,
	"to_ayah" integer NOT NULL,
	"page" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'learning' NOT NULL,
	"mastery" integer DEFAULT 20 NOT NULL,
	"difficulty" integer DEFAULT 3 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"last_recited" text,
	"next_review" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"student_id" integer,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"type" text DEFAULT 'progress' NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nourania_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer,
	"class_id" integer,
	"lesson_id" integer NOT NULL,
	"game_type" text,
	"game_id" integer,
	"difficulty" integer DEFAULT 1 NOT NULL,
	"due_date" text,
	"note" text,
	"assigned_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nourania_audio" (
	"id" serial PRIMARY KEY NOT NULL,
	"item" text NOT NULL,
	"audio_data" text NOT NULL,
	"mime" text DEFAULT 'audio/webm' NOT NULL,
	"recorded_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nourania_audio_item_unique" UNIQUE("item")
);
--> statement-breakpoint
CREATE TABLE "nourania_competitions" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"mode" text DEFAULT 'team' NOT NULL,
	"lesson_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"class_id" integer,
	"status" text DEFAULT 'closed' NOT NULL,
	"teams" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"start_date" text,
	"end_date" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nourania_games" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"game_type" text NOT NULL,
	"lesson_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"difficulty" integer DEFAULT 1 NOT NULL,
	"question_count" integer DEFAULT 10 NOT NULL,
	"objective" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"created_by" integer,
	"approved_by" integer,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nourania_mastery" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"item" text NOT NULL,
	"skill" text NOT NULL,
	"lesson_id" integer NOT NULL,
	"correct" integer DEFAULT 0 NOT NULL,
	"wrong" integer DEFAULT 0 NOT NULL,
	"spoken_correct" integer DEFAULT 0 NOT NULL,
	"spoken_wrong" integer DEFAULT 0 NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nourania_progress" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"lesson_id" integer NOT NULL,
	"status" text DEFAULT 'locked' NOT NULL,
	"teacher_locked" boolean DEFAULT false NOT NULL,
	"best_score" integer DEFAULT 0 NOT NULL,
	"stars" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"games_passed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nourania_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"lesson_id" integer NOT NULL,
	"game_type" text NOT NULL,
	"game_id" integer,
	"difficulty" integer DEFAULT 1 NOT NULL,
	"mode" text DEFAULT 'solo' NOT NULL,
	"correct" integer DEFAULT 0 NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"details" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nourania_reviews" (
	"id" serial PRIMARY KEY NOT NULL,
	"lesson_id" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"hidden" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "nourania_reviews_lesson_id_unique" UNIQUE("lesson_id")
);
--> statement-breakpoint
CREATE TABLE "ot_studio_errors" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"source" text NOT NULL,
	"code" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ot_studio_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"recording_allowed" boolean DEFAULT true NOT NULL,
	"consent_required" boolean DEFAULT true NOT NULL,
	"retention_days" integer DEFAULT 90 NOT NULL,
	"approved_reciters" jsonb DEFAULT '["ar.husary","ar.minshawi","ar.mahermuaiqly","ar.abdulbasitmurattal"]'::jsonb NOT NULL,
	"quran_lab_key" text,
	"privacy_notice" text DEFAULT 'Recordings are private to the student, parent, and assigned teacher. Parent/guardian consent is required before saving.' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ot_studio_takes" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"assignment_id" integer,
	"mode" text DEFAULT 'reading' NOT NULL,
	"surah_number" integer NOT NULL,
	"surah_name" text NOT NULL,
	"from_ayah" integer DEFAULT 1 NOT NULL,
	"to_ayah" integer DEFAULT 1 NOT NULL,
	"reciter_id" text DEFAULT 'ar.husary' NOT NULL,
	"audio_data" text,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"transcript" text DEFAULT '' NOT NULL,
	"engine_used" text DEFAULT 'browser-speech' NOT NULL,
	"consent_given" boolean DEFAULT true NOT NULL,
	"analysis" jsonb,
	"status" text DEFAULT 'saved' NOT NULL,
	"teacher_comment" text,
	"teacher_audio" text,
	"teacher_reviewed_by" integer,
	"teacher_overrides" jsonb DEFAULT '{"dismissedIndices":[],"confirmedIndices":[]}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "otrojah_whiteboards" (
	"class_id" integer PRIMARY KEY NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"strokes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"payment_id" integer NOT NULL,
	"stage" text NOT NULL,
	"channel" text NOT NULL,
	"recipient" text,
	"status" text DEFAULT 'sending' NOT NULL,
	"provider" text,
	"message" text,
	"error" text,
	"outcome" text,
	"note" text,
	"completed_by" integer,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer,
	"amount" integer NOT NULL,
	"kind" text DEFAULT 'Tuition' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"method" text,
	"due_date" text NOT NULL,
	"session_start" text,
	"paid_at" text,
	"receipt_no" text NOT NULL,
	"notes" text,
	CONSTRAINT "payments_receipt_no_unique" UNIQUE("receipt_no")
);
--> statement-breakpoint
CREATE TABLE "payroll_reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"school" text NOT NULL,
	"payroll_id" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"first_notified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_notified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "payroll_reminders_payroll_id_unique" UNIQUE("payroll_id")
);
--> statement-breakpoint
CREATE TABLE "qg_assignments" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer,
	"class_id" integer,
	"game_key" text NOT NULL,
	"custom_game_id" integer,
	"topic_slug" text,
	"difficulty" integer DEFAULT 1 NOT NULL,
	"mode" text DEFAULT 'homework' NOT NULL,
	"due_date" text,
	"note" text,
	"assigned_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qg_custom_games" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"template_id" text DEFAULT 'quick-fire' NOT NULL,
	"category" text DEFAULT 'tajweed' NOT NULL,
	"topic_slugs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"age_group" text DEFAULT '9-12' NOT NULL,
	"duration_min" integer DEFAULT 10 NOT NULL,
	"reward_xp" integer DEFAULT 50 NOT NULL,
	"difficulty" integer DEFAULT 2 NOT NULL,
	"max_participants" integer DEFAULT 30 NOT NULL,
	"team_mode" boolean DEFAULT false NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"scoring_rules" text DEFAULT '' NOT NULL,
	"ai_prompt" text,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"is_template" boolean DEFAULT false NOT NULL,
	"created_by" integer,
	"approved_by" integer,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qg_live_rooms" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"host_user_id" integer,
	"class_id" integer,
	"mode" text DEFAULT 'live' NOT NULL,
	"game_key" text DEFAULT 'quick-fire' NOT NULL,
	"custom_game_id" integer,
	"topic_slug" text DEFAULT 'noon-sakinah' NOT NULL,
	"status" text DEFAULT 'lobby' NOT NULL,
	"current_index" integer DEFAULT 0 NOT NULL,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"teams" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"participants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"deadline" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qg_live_rooms_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "qg_player_profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"avatar_id" text DEFAULT 'lantern' NOT NULL,
	"unlocked_avatars" jsonb DEFAULT '["lantern","compass"]'::jsonb NOT NULL,
	"empire_resources" jsonb DEFAULT '{"scrolls":40,"gold":60,"gems":10}'::jsonb NOT NULL,
	"empire_buildings" jsonb DEFAULT '{"library":1,"garden":1}'::jsonb NOT NULL,
	"empire_decorations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"adventure_stage" integer DEFAULT 1 NOT NULL,
	"adventure_stars" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"flashcard_srs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"daily_challenge_date" text,
	"daily_challenge_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qg_player_profiles_student_id_unique" UNIQUE("student_id")
);
--> statement-breakpoint
CREATE TABLE "qg_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"topic_slug" text NOT NULL,
	"category" text DEFAULT 'tajweed' NOT NULL,
	"difficulty" integer DEFAULT 1 NOT NULL,
	"age_group" text DEFAULT '6-18' NOT NULL,
	"prompt_en" text NOT NULL,
	"prompt_fr" text NOT NULL,
	"prompt_ar" text NOT NULL,
	"quranic_text" text,
	"surah_ref" text,
	"global_ayah" integer,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"correct_index" integer DEFAULT 0 NOT NULL,
	"explanation_en" text NOT NULL,
	"explanation_fr" text NOT NULL,
	"explanation_ar" text NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"created_by" integer,
	"approved_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qg_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"game_key" text NOT NULL,
	"custom_game_id" integer,
	"category" text DEFAULT 'tajweed' NOT NULL,
	"topic_slug" text DEFAULT 'general' NOT NULL,
	"difficulty" integer DEFAULT 1 NOT NULL,
	"questions_total" integer DEFAULT 0 NOT NULL,
	"correct_count" integer DEFAULT 0 NOT NULL,
	"accuracy" integer DEFAULT 0 NOT NULL,
	"avg_response_ms" integer DEFAULT 0 NOT NULL,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"xp_earned" integer DEFAULT 0 NOT NULL,
	"weak_topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"details" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qg_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"xp_per_correct" integer DEFAULT 10 NOT NULL,
	"xp_completion_bonus" integer DEFAULT 20 NOT NULL,
	"xp_consistency_bonus" integer DEFAULT 25 NOT NULL,
	"xp_improvement_bonus" integer DEFAULT 15 NOT NULL,
	"daily_goal_games" integer DEFAULT 3 NOT NULL,
	"teacher_can_create" boolean DEFAULT true NOT NULL,
	"teacher_can_use_ai" boolean DEFAULT true NOT NULL,
	"teacher_can_publish" boolean DEFAULT false NOT NULL,
	"teacher_can_host_live" boolean DEFAULT true NOT NULL,
	"enabled_categories" jsonb DEFAULT '["tajweed","hifz","morajaa","letters","knowledge","classroom"]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qg_topic_mastery" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"topic_slug" text NOT NULL,
	"correct" integer DEFAULT 0 NOT NULL,
	"wrong" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_practiced" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qg_topics" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"category" text DEFAULT 'tajweed' NOT NULL,
	"title_en" text NOT NULL,
	"title_fr" text NOT NULL,
	"title_ar" text NOT NULL,
	"summary_en" text NOT NULL,
	"summary_fr" text NOT NULL,
	"summary_ar" text NOT NULL,
	"subtopics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"letters" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qg_topics_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "quran_surah_cache" (
	"surah_number" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"arabic_name" text NOT NULL,
	"meaning" text NOT NULL,
	"revelation" text DEFAULT 'Meccan' NOT NULL,
	"page" integer DEFAULT 1 NOT NULL,
	"first_global_ayah" integer NOT NULL,
	"verses" jsonb NOT NULL,
	"cached_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recordings" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"surah_name" text NOT NULL,
	"ayah" integer NOT NULL,
	"audio_data" text,
	"transcript" text,
	"analysis" jsonb,
	"duration" integer DEFAULT 0 NOT NULL,
	"teacher_feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"memorization_id" integer,
	"title" text NOT NULL,
	"scheduled_for" text NOT NULL,
	"completed_at" timestamp with time zone,
	"result" text,
	"error_count" integer DEFAULT 0 NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"source" text DEFAULT 'smart' NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "school_other_income" (
	"id" serial PRIMARY KEY NOT NULL,
	"school" text NOT NULL,
	"category" text NOT NULL,
	"source" text NOT NULL,
	"amount" integer NOT NULL,
	"date" text NOT NULL,
	"method" text,
	"reference" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" text DEFAULT 'teacher' NOT NULL,
	"job_title" text DEFAULT 'Quran Teacher' NOT NULL,
	"phone" text,
	"status" text DEFAULT 'active' NOT NULL,
	"hired_at" text NOT NULL,
	"salary" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"parent_id" integer,
	"teacher_id" integer,
	"class_id" integer,
	"admission_no" text NOT NULL,
	"name" text NOT NULL,
	"age" integer NOT NULL,
	"gender" text DEFAULT 'male' NOT NULL,
	"level" text DEFAULT 'Foundation' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"memorized_pages" integer DEFAULT 0 NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"streak" integer DEFAULT 0 NOT NULL,
	"last_active" text,
	"joined_at" text NOT NULL,
	"preferred_reciter" text,
	"reciter_locked" boolean DEFAULT false NOT NULL,
	"last_listened_surah" integer,
	"last_listened_ayah" integer,
	CONSTRAINT "students_admission_no_unique" UNIQUE("admission_no")
);
--> statement-breakpoint
CREATE TABLE "teacher_attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"school" text NOT NULL,
	"teacher_id" integer NOT NULL,
	"group_id" integer NOT NULL,
	"work_date" text,
	"duration_minutes" integer,
	"check_in" timestamp with time zone DEFAULT now() NOT NULL,
	"check_out" timestamp with time zone,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"review_note" text
);
--> statement-breakpoint
CREATE TABLE "teacher_payroll" (
	"id" serial PRIMARY KEY NOT NULL,
	"school" text NOT NULL,
	"otrojah_staff_id" integer,
	"aq_teacher_id" integer,
	"period" text NOT NULL,
	"amount" integer NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"paid_at" text,
	"method" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'parent' NOT NULL,
	"phone" text,
	"language" text DEFAULT 'en' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_attendance" ADD CONSTRAINT "aq_attendance_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_attendance" ADD CONSTRAINT "aq_attendance_student_id_aq_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_attendance" ADD CONSTRAINT "aq_attendance_recorded_by_aq_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."aq_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_enrollments" ADD CONSTRAINT "aq_enrollments_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_enrollments" ADD CONSTRAINT "aq_enrollments_student_id_aq_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_enrollments" ADD CONSTRAINT "aq_enrollments_transferred_to_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("transferred_to_halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_evaluations" ADD CONSTRAINT "aq_evaluations_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_evaluations" ADD CONSTRAINT "aq_evaluations_student_id_aq_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_evaluations" ADD CONSTRAINT "aq_evaluations_teacher_id_aq_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."aq_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_halaqa_teachers" ADD CONSTRAINT "aq_halaqa_teachers_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_halaqa_teachers" ADD CONSTRAINT "aq_halaqa_teachers_teacher_id_aq_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_halaqas" ADD CONSTRAINT "aq_halaqas_created_by_aq_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."aq_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_progress" ADD CONSTRAINT "aq_progress_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_progress" ADD CONSTRAINT "aq_progress_student_id_aq_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_progress" ADD CONSTRAINT "aq_progress_teacher_id_aq_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."aq_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_sessions" ADD CONSTRAINT "aq_sessions_user_id_aq_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_studio_errors" ADD CONSTRAINT "aq_studio_errors_user_id_aq_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."aq_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_studio_takes" ADD CONSTRAINT "aq_studio_takes_student_id_aq_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_studio_takes" ADD CONSTRAINT "aq_studio_takes_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_studio_takes" ADD CONSTRAINT "aq_studio_takes_task_id_aq_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."aq_tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_studio_takes" ADD CONSTRAINT "aq_studio_takes_teacher_reviewed_by_aq_users_id_fk" FOREIGN KEY ("teacher_reviewed_by") REFERENCES "public"."aq_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_tasks" ADD CONSTRAINT "aq_tasks_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_tasks" ADD CONSTRAINT "aq_tasks_student_id_aq_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."aq_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_tasks" ADD CONSTRAINT "aq_tasks_teacher_id_aq_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."aq_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_tuition_payments" ADD CONSTRAINT "aq_tuition_payments_student_id_aq_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."aq_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aq_whiteboards" ADD CONSTRAINT "aq_whiteboards_halaqa_id_aq_halaqas_id_fk" FOREIGN KEY ("halaqa_id") REFERENCES "public"."aq_halaqas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_teacher_id_staff_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_challenge_id_challenges_id_fk" FOREIGN KEY ("challenge_id") REFERENCES "public"."challenges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "classes" ADD CONSTRAINT "classes_teacher_id_staff_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_goals" ADD CONSTRAINT "daily_goals_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_teacher_id_staff_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_plans" ADD CONSTRAINT "learning_plans_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memorizations" ADD CONSTRAINT "memorizations_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_assignments" ADD CONSTRAINT "nourania_assignments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_assignments" ADD CONSTRAINT "nourania_assignments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_assignments" ADD CONSTRAINT "nourania_assignments_game_id_nourania_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."nourania_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_assignments" ADD CONSTRAINT "nourania_assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_audio" ADD CONSTRAINT "nourania_audio_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_competitions" ADD CONSTRAINT "nourania_competitions_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_competitions" ADD CONSTRAINT "nourania_competitions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_games" ADD CONSTRAINT "nourania_games_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_games" ADD CONSTRAINT "nourania_games_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_mastery" ADD CONSTRAINT "nourania_mastery_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_progress" ADD CONSTRAINT "nourania_progress_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_results" ADD CONSTRAINT "nourania_results_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nourania_reviews" ADD CONSTRAINT "nourania_reviews_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ot_studio_errors" ADD CONSTRAINT "ot_studio_errors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ot_studio_takes" ADD CONSTRAINT "ot_studio_takes_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ot_studio_takes" ADD CONSTRAINT "ot_studio_takes_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ot_studio_takes" ADD CONSTRAINT "ot_studio_takes_teacher_reviewed_by_users_id_fk" FOREIGN KEY ("teacher_reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "otrojah_whiteboards" ADD CONSTRAINT "otrojah_whiteboards_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_completed_by_users_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_reminders" ADD CONSTRAINT "payroll_reminders_payroll_id_teacher_payroll_id_fk" FOREIGN KEY ("payroll_id") REFERENCES "public"."teacher_payroll"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_assignments" ADD CONSTRAINT "qg_assignments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_assignments" ADD CONSTRAINT "qg_assignments_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_assignments" ADD CONSTRAINT "qg_assignments_custom_game_id_qg_custom_games_id_fk" FOREIGN KEY ("custom_game_id") REFERENCES "public"."qg_custom_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_assignments" ADD CONSTRAINT "qg_assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_custom_games" ADD CONSTRAINT "qg_custom_games_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_custom_games" ADD CONSTRAINT "qg_custom_games_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_live_rooms" ADD CONSTRAINT "qg_live_rooms_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_live_rooms" ADD CONSTRAINT "qg_live_rooms_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_live_rooms" ADD CONSTRAINT "qg_live_rooms_custom_game_id_qg_custom_games_id_fk" FOREIGN KEY ("custom_game_id") REFERENCES "public"."qg_custom_games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_player_profiles" ADD CONSTRAINT "qg_player_profiles_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_questions" ADD CONSTRAINT "qg_questions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_questions" ADD CONSTRAINT "qg_questions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_sessions" ADD CONSTRAINT "qg_sessions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_sessions" ADD CONSTRAINT "qg_sessions_custom_game_id_qg_custom_games_id_fk" FOREIGN KEY ("custom_game_id") REFERENCES "public"."qg_custom_games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qg_topic_mastery" ADD CONSTRAINT "qg_topic_mastery_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recordings" ADD CONSTRAINT "recordings_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revisions" ADD CONSTRAINT "revisions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revisions" ADD CONSTRAINT "revisions_memorization_id_memorizations_id_fk" FOREIGN KEY ("memorization_id") REFERENCES "public"."memorizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff" ADD CONSTRAINT "staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_parent_id_users_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_teacher_id_staff_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_class_id_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_payroll" ADD CONSTRAINT "teacher_payroll_otrojah_staff_id_staff_id_fk" FOREIGN KEY ("otrojah_staff_id") REFERENCES "public"."staff"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teacher_payroll" ADD CONSTRAINT "teacher_payroll_aq_teacher_id_aq_users_id_fk" FOREIGN KEY ("aq_teacher_id") REFERENCES "public"."aq_users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aq_halaqa_teacher_unique" ON "aq_halaqa_teachers" USING btree ("halaqa_id","teacher_id");--> statement-breakpoint
CREATE UNIQUE INDEX "nourania_mastery_student_item_skill" ON "nourania_mastery" USING btree ("student_id","item","skill");--> statement-breakpoint
CREATE UNIQUE INDEX "nourania_progress_student_lesson" ON "nourania_progress" USING btree ("student_id","lesson_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_reminder_stage_channel" ON "payment_reminders" USING btree ("payment_id","stage","channel");--> statement-breakpoint
CREATE UNIQUE INDEX "qg_topic_mastery_student_topic" ON "qg_topic_mastery" USING btree ("student_id","topic_slug");