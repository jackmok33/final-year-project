/** Registry of every *.content.ts module, read through the useContent() hook. */
import { brandingContent } from './branding.content'
import { accountsTableContent } from './components/admin/AccountsTable.content'
import { accessRequestsTableContent } from './components/admin/AccessRequestsTable.content'
import { temporaryPasswordDialogContent } from './components/admin/TemporaryPasswordDialog.content'
import { userFormContent } from './components/admin/UserForm.content'
import { applicationFiltersContent } from './components/applications/ApplicationFilters.content'
import { applicationTableContent } from './components/applications/ApplicationTable.content'
import { documentUploadContent } from './components/applications/DocumentUpload.content'
import { newApplicationFormContent } from './components/applications/NewApplicationForm.content'
import { uploadGuidanceContent } from './components/applications/UploadGuidance.content'
import { applicantProfileCardContent } from './components/assessment/ApplicantProfileCard.content'
import { correctionFormContent } from './components/assessment/CorrectionForm.content'
import { decisionFormContent } from './components/assessment/DecisionForm.content'
import { englishTestCheckCardContent } from './components/assessment/EnglishTestCheckCard.content'
import { englishTestFactsContent } from './components/assessment/EnglishTestFacts.content'
import { evidenceSummaryContent } from './components/assessment/EvidenceSummary.content'
import { outcomeOptionsContent } from './components/assessment/OutcomeOptions.content'
import { recommendationPanelContent } from './components/assessment/RecommendationPanel.content'
import { recommendationSummaryContent } from './components/assessment/RecommendationSummary.content'
import { tutorCorrectionsContent } from './components/assessment/TutorCorrections.content'
import { reviewFlagsContent } from './components/assessment/ReviewFlags.content'
import { sectionAssessmentsContent } from './components/assessment/SectionAssessments.content'
import { authScreenContent } from './components/auth/AuthScreen.content'
import { changePasswordFormContent } from './components/auth/ChangePasswordForm.content'
import { demoSignInContent } from './components/auth/DemoSignIn.content'
import { helpDialogContent } from './components/auth/HelpDialog.content'
import { protectedRouteContent } from './components/auth/ProtectedRoute.content'
import { registerFormContent } from './components/auth/RegisterForm.content'
import { signInIntroContent } from './components/auth/SignInIntro.content'
import { batchListContent } from './components/batches/BatchList.content'
import { courseAnalyticsContent } from './components/batches/CourseAnalytics.content'
import { zipUploadPanelContent } from './components/batches/ZipUploadPanel.content'
import { applicationSummaryCardsContent } from './components/shared/ApplicationSummaryCards.content'
import { commonContent } from './components/shared/common.content'
import { criteriaFieldsContent } from './components/criteria/CriteriaFields.content'
import { criteriaFormContent } from './components/criteria/CriteriaForm.content'
import { documentNavigationContent } from './components/evidence/DocumentNavigation.content'
import { pdfViewerContent } from './components/evidence/PdfViewer.content'
import { layoutContent } from './components/layout/Layout.content'
import { workspaceHeaderContent } from './components/layout/WorkspaceHeader.content'
import { workspaceNavigationContent } from './components/layout/WorkspaceNavigation.content'
import { createWorkspaceDialogContent } from './components/workspace/CreateWorkspaceDialog.content'
import { moduleCardsContent } from './components/workspace/ModuleCards.content'
import { applicationsPageContent } from './pages/applications/ApplicationsPage.content'
import { assessmentPageContent } from './pages/assessment/AssessmentPage.content'
import { correctionPageContent } from './pages/assessment/CorrectionPage.content'
import { criteriaPageContent } from './pages/intake/CriteriaPage.content'
import { decisionPageContent } from './pages/assessment/DecisionPage.content'
import { evidencePageContent } from './pages/assessment/EvidencePage.content'
import { legacyRedirectPageContent } from './pages/LegacyRedirectPage.content'
import { loginPageContent } from './pages/auth/LoginPage.content'
import { registerPageContent } from './pages/auth/RegisterPage.content'
import { setPasswordPageContent } from './pages/auth/SetPasswordPage.content'
import { modulesPageContent } from './pages/programmes/ModulesPage.content'
import { newApplicationPageContent } from './pages/applications/NewApplicationPage.content'
import { uploadBatchesPageContent } from './pages/intake/UploadBatchesPage.content'
import { usersAccessPageContent } from './pages/admin/UsersAccessPage.content'
import { serviceHealthPageContent } from './pages/admin/ServiceHealthPage.content'

export const content = {
  accessRequestsTable: accessRequestsTableContent,
  authScreen: authScreenContent,
  helpDialog: helpDialogContent,
  registerForm: registerFormContent,
  registerPage: registerPageContent,
  setPasswordPage: setPasswordPageContent,
  temporaryPasswordDialog: temporaryPasswordDialogContent,
  accountsTable: accountsTableContent,
  applicantProfileCard: applicantProfileCardContent,
  applicationFilters: applicationFiltersContent,
  applicationsPage: applicationsPageContent,
  applicationSummaryCards: applicationSummaryCardsContent,
  applicationTable: applicationTableContent,
  assessmentPage: assessmentPageContent,
  batchList: batchListContent,
  branding: brandingContent,
  changePasswordForm: changePasswordFormContent,
  common: commonContent,
  correctionForm: correctionFormContent,
  correctionPage: correctionPageContent,
  courseAnalytics: courseAnalyticsContent,
  createWorkspaceDialog: createWorkspaceDialogContent,
  criteriaFields: criteriaFieldsContent,
  criteriaForm: criteriaFormContent,
  criteriaPage: criteriaPageContent,
  decisionForm: decisionFormContent,
  decisionPage: decisionPageContent,
  demoSignIn: demoSignInContent,
  documentNavigation: documentNavigationContent,
  documentUpload: documentUploadContent,
  englishTestCheckCard: englishTestCheckCardContent,
  englishTestFacts: englishTestFactsContent,
  evidencePage: evidencePageContent,
  evidenceSummary: evidenceSummaryContent,
  layout: layoutContent,
  legacyRedirectPage: legacyRedirectPageContent,
  loginPage: loginPageContent,
  moduleCards: moduleCardsContent,
  modulesPage: modulesPageContent,
  newApplicationForm: newApplicationFormContent,
  newApplicationPage: newApplicationPageContent,
  outcomeOptions: outcomeOptionsContent,
  pdfViewer: pdfViewerContent,
  protectedRoute: protectedRouteContent,
  recommendationPanel: recommendationPanelContent,
  recommendationSummary: recommendationSummaryContent,
  reviewFlags: reviewFlagsContent,
  sectionAssessments: sectionAssessmentsContent,
  tutorCorrections: tutorCorrectionsContent,
  serviceHealthPage: serviceHealthPageContent,
  signInIntro: signInIntroContent,
  uploadBatchesPage: uploadBatchesPageContent,
  uploadGuidance: uploadGuidanceContent,
  userForm: userFormContent,
  usersAccessPage: usersAccessPageContent,
  workspaceHeader: workspaceHeaderContent,
  workspaceNavigation: workspaceNavigationContent,
  zipUploadPanel: zipUploadPanelContent,
} as const

export type ContentKey = keyof typeof content
