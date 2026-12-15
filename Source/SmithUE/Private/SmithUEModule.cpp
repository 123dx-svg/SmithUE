// Copyright 2026, 123dx-svg. MIT License.

#include "SmithUEModule.h"
#include "Transport/SmithUEHttpServer.h"
#include "SmithUESettings.h"
#include "SmithUESettingsCustomization.h"
#include "Utils/SmithUECliChecker.h"
#include "Utils/SmithUEUpdateChecker.h"

#include "Commands/SmithUEAssetCommands.h"
#include "Commands/SmithUEAssetFactoryCommands.h"
#include "Commands/SmithUEBlueprintCommands.h"
#include "Commands/SmithUEEditorCommands.h"
#include "Commands/SmithUEInteractionCommands.h"
#include "Commands/SmithUEMaterialCommands.h"
#include "Commands/SmithUEMaterialFunctionCommands.h"
#include "Commands/SmithUEProjectCommands.h"
#include "Blueprint/SmithUEBpAtomicAPI.h"
#include "Commands/SmithUEViewportCommands.h"
#include "Commands/SmithUEObservationCommands.h"
#include "Commands/SmithUEScreenshotCommands.h"
#include "Commands/SmithUETextureCommands.h"
#include "Commands/SmithUESourceAnalysisCommands.h"
#include "Commands/SmithUENiagaraCommands.h"
#include "Commands/SmithUELevelCommands.h"
#include "Commands/SmithUEDebugCommands.h"
#include "Commands/SmithUEDataCommands.h"
#include "Commands/SmithUESequencerCommands.h"
#include "Commands/SmithUEEnvironmentCommands.h"
#include "Commands/SmithUEPIECommands.h"
#include "Commands/SmithUEAnimCommands.h"
#include "Commands/SmithUEInputCommands.h"
#include "Commands/SmithUEUMGCommands.h"
#include "Commands/SmithUEAssetAuditCommands.h"
#include "Commands/SmithUELiveCodingCommands.h"
#include "Commands/SmithUEDialogCommands.h"
#include "Dialog/SmithUEDialogWatcher.h"
#include "Commands/SmithUEPCGCommands.h"
#include "Commands/SmithUEAICommands.h"
#include "Commands/SmithUEInsightsCommands.h"
#include "Commands/SmithUEMeshCommands.h"
#include "UI/SSmithUEStatusIndicator.h"
#include "Editor.h"
#include "Modules/ModuleManager.h"
#include "PropertyEditorModule.h"
#include "ToolMenus.h"
#include "Containers/Ticker.h"
#include "ToolRegistry/SmithUEToolRegistry.h"

DEFINE_LOG_CATEGORY(LogSmithUE);

#define LOCTEXT_NAMESPACE "FSmithUEModule"

void FSmithUEModule::StartupModule()
{
	UE_LOG(LogSmithUE, Log, TEXT("SmithUE module starting up..."));

	if (IsRunningCommandlet())
	{
		UE_LOG(LogSmithUE, Log, TEXT("SmithUE: Running in commandlet mode, skipping server and UI initialization."));
		return;
	}

	FSmithUEToolRegistry::RegisterBuiltinCommands();
	FSmithUEProjectCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEMaterialCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEMaterialFunctionCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEAssetCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEAssetFactoryCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEEditorCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEInteractionCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEBpAtomicAPI::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEBlueprintCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEViewportCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEObservationCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEScreenshotCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUETextureCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUESourceAnalysisCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUENiagaraCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUELevelCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEDebugCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEDataCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUESequencerCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEEnvironmentCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEPIECommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEAnimCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEInputCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEUMGCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEAssetAuditCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUELiveCodingCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEDialogCommands::RegisterTools(FSmithUEToolRegistry::Get());
#if SMITHUE_UE58
	FSmithUEPCGCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEAICommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEInsightsCommands::RegisterTools(FSmithUEToolRegistry::Get());
	FSmithUEMeshCommands::RegisterTools(FSmithUEToolRegistry::Get());
#endif

	// Arm the modal-dialog watcher so blocking editor prompts can be observed and
	// closed via worker-safe tools even while they jam the game thread.
	FSmithUEDialogWatcher::Get().Initialize();

	// Register project settings detail customization (clickable URLs)
	FPropertyEditorModule& PropertyModule = FModuleManager::LoadModuleChecked<FPropertyEditorModule>(TEXT("PropertyEditor"));
	PropertyModule.RegisterCustomClassLayout(
		USmithUESettings::StaticClass()->GetFName(),
		FOnGetDetailCustomizationInstance::CreateStatic(&FSmithUESettingsCustomization::MakeInstance));

	if (GEditor != nullptr)
	{
		GEditor->GetEditorSubsystem<USmithUEHttpServer>();
	}
	else
	{
		UE_LOG(LogSmithUE, Warning, TEXT("GEditor is not available yet; SmithUE subsystems will initialize with the editor subsystem collection."));
	}

	// Register status bar indicator
 	UToolMenus::RegisterStartupCallback(
		FSimpleMulticastDelegate::FDelegate::CreateLambda([]()
		{
			UToolMenu* StatusBarMenu = UToolMenus::Get()->ExtendMenu(TEXT("LevelEditor.StatusBar.ToolBar"));
			if (StatusBarMenu != nullptr)
			{
				FToolMenuSection& Section = StatusBarMenu->FindOrAddSection(TEXT("SmithUE"));
				Section.AddEntry(
					FToolMenuEntry::InitWidget(
						TEXT("SmithUEStatus"),
						SNew(SSmithUEStatusIndicator),
						FText::GetEmpty()
					)
				);
			}
		})
	);

	// Schedule non-blocking environment checks ~7s after startup.
	// Process PATH is fixed at launch; the delay avoids blocking initial frame rendering.
	FTSTicker::GetCoreTicker().AddTicker(
		FTickerDelegate::CreateLambda([](float DeltaTime) -> bool
		{
			const USmithUESettings* Settings = GetDefault<USmithUESettings>();
			if (Settings)
			{
				if (Settings->bCheckForUpdatesOnStartup)
				{
					FSmithUEUpdateChecker::CheckForUpdate();
				}
				if (Settings->bCheckCliOnStartup)
				{
					FSmithUECliChecker::CheckCliEnvironment();
				}
			}
			return false; // one-shot
		}),
		7.0f
	);

	UE_LOG(LogSmithUE, Log, TEXT("SmithUE module started successfully."));
}

void FSmithUEModule::ShutdownModule()
{
	UE_LOG(LogSmithUE, Log, TEXT("SmithUE module shutting down..."));

	FSmithUEDialogWatcher::Get().Shutdown();

	if (UObjectInitialized() && UToolMenus::IsToolMenuUIEnabled())
	{
		UToolMenus::Get()->RemoveSection(TEXT("LevelEditor.StatusBar.ToolBar"), TEXT("SmithUE"));
	}

	if (FModuleManager::Get().IsModuleLoaded(TEXT("PropertyEditor")))
	{
		FPropertyEditorModule& PropertyModule = FModuleManager::GetModuleChecked<FPropertyEditorModule>(TEXT("PropertyEditor"));
		PropertyModule.UnregisterCustomClassLayout(USmithUESettings::StaticClass()->GetFName());
	}

	UE_LOG(LogSmithUE, Log, TEXT("SmithUE module shut down."));
}

FSmithUEModule& FSmithUEModule::Get()
{
	return FModuleManager::GetModuleChecked<FSmithUEModule>("SmithUE");
}

bool FSmithUEModule::IsAvailable()
{
	return FModuleManager::Get().IsModuleLoaded("SmithUE");
}

#undef LOCTEXT_NAMESPACE

IMPLEMENT_MODULE(FSmithUEModule, SmithUE)
