# U7 Soccer Rotation Matrix Application

## Overview

This is a U7 soccer team rotation planning application built with React and Express. The app helps coaches create fair player rotation schedules for 7v7 soccer games (1 goalkeeper + 6 field positions) across 4 quarters, with mid-quarter substitutions allowed for field players. The system ensures equitable playing time, position variety, and prevents players from sitting out more than half a game consecutively.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture

**Framework**: React with TypeScript using Vite as the build tool

**UI Component System**: Shadcn/ui (Radix UI primitives with Tailwind CSS)
- Uses the "New York" style variant
- Implements CSS variables for theming
- Component aliases configured for clean imports (@/components, @/lib, @/hooks)

**Styling**: Tailwind CSS with custom design tokens
- Neutral base color scheme
- Custom CSS variables for colors, shadows, and typography
- Configured with PostCSS and Autoprefixer

**State Management**: 
- React hooks (useState, useMemo) for local component state
- TanStack Query (React Query) for server state management (configured but not actively used in current implementation)

**Routing**: Wouter (lightweight client-side routing)
- Single home route serving the rotation matrix interface
- 404 fallback route

**Core Algorithm**: 
- Client-side rotation generation using Fisher-Yates shuffle with seeded pseudo-random number generator (LCG algorithm)
- Deterministic results per generation for reproducibility
- Complex constraint satisfaction for player positions and playing time

### Backend Architecture

**Framework**: Express.js with TypeScript

**Server Configuration**:
- ESM modules (type: "module")
- Development mode uses tsx for hot reloading
- Production build uses esbuild for bundling

**Middleware**:
- JSON body parsing with raw body capture for webhook support
- Request logging with timing and response capture
- CORS and credential handling configured

**Development Environment**:
- Vite dev server integration in middleware mode
- HMR (Hot Module Replacement) support
- Replit-specific plugins for development tools (cartographer, dev banner, runtime error overlay)

**Storage Layer**:
- In-memory storage implementation (MemStorage class)
- Abstracted storage interface (IStorage) for future database integration
- Currently implements user CRUD operations

### Database Schema

**ORM**: Drizzle ORM with PostgreSQL dialect

**Schema Definition** (shared/schema.ts):
- Users table with UUID primary keys (generated via gen_random_uuid())
- Username/password authentication fields
- Zod schema validation using drizzle-zod integration

**Configuration**:
- Migrations output to ./migrations directory
- Database credentials from DATABASE_URL environment variable
- Schema shared between client and server via @shared alias

**Note**: Database integration is configured but not actively connected to the application logic. The app currently uses in-memory storage.

### Build & Development Pipeline

**Development**:
- Concurrent client (Vite) and server (tsx) execution
- TypeScript strict mode enabled
- Module resolution set to "bundler" for optimal path resolution

**Production Build**:
- Client: Vite builds to dist/public
- Server: esbuild bundles to dist with ESM format
- Platform-specific Node.js bundle with external packages

**Type Checking**: Separate tsc --noEmit step for validation

## External Dependencies

### UI Framework
- **Radix UI**: Comprehensive set of accessible, unstyled component primitives (@radix-ui/react-*)
- **Tailwind CSS**: Utility-first CSS framework with class-variance-authority for variant management
- **Lucide React**: Icon library

### Data Management
- **TanStack Query**: Server state management and data fetching (configured, minimal usage)
- **React Hook Form**: Form validation with @hookform/resolvers and Zod schemas
- **date-fns**: Date manipulation utilities

### Database & ORM
- **Drizzle ORM**: TypeScript ORM with schema definitions
- **@neondatabase/serverless**: Neon PostgreSQL serverless driver
- **drizzle-zod**: Automatic Zod schema generation from Drizzle schemas

### Build Tools
- **Vite**: Frontend build tool and dev server
- **esbuild**: Fast JavaScript bundler for production server
- **tsx**: TypeScript execution for development

### Development Tools (Replit-specific)
- **@replit/vite-plugin-cartographer**: Code mapping
- **@replit/vite-plugin-dev-banner**: Development environment banner
- **@replit/vite-plugin-runtime-error-modal**: Runtime error overlay

### Routing & Navigation
- **wouter**: Lightweight client-side routing (~1.2KB)

### Additional Libraries
- **embla-carousel-react**: Carousel component
- **cmdk**: Command menu component (⌘K style)
- **vaul**: Drawer component
- **input-otp**: OTP input component
- **react-day-picker**: Calendar/date picker
- **recharts**: Charting library (configured but unused in current implementation)